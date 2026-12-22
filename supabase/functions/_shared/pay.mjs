/*
 * Buying credits. PayMongo (the Philippines: GCash, Maya, QR Ph, cards) takes payment on a
 * checkout page this server opens for the user and the pack; Freemius (elsewhere, in US dollars,
 * as merchant of record) on its hosted checkout, with the user's email filled in and fixed. Each
 * reports the payment to jobsave-pay (createPayHandler), which adds the credits once.
 *
 * Not yet tried against either provider. PayMongo's docs show the signature header both as a bare
 * HMAC of the body and, in older pages, as "t=…,te=…,li=…" signing "<t>.<body>": both are
 * accepted. Freemius's docs don't show its event's fields; those read here (objects.user.email,
 * objects.payment) need checking against a real event (Webhooks > Events in its dashboard).
 */

import { PACKS, freemiusPlans } from './catalog.mjs';
import { json, supabase, hmacHex, sameText } from './server.mjs';

const PAYMONGO = 'https://api.paymongo.com/v2/checkout_sessions';
const SITE = 'https://jiraldcalusay.github.io/job-tracker/';

/** The payment page's address for this pack and user, or throws. */
export async function startCheckout(pack, user, { env, fetch: f = fetch, db }) {
  const site = String(env.JOBSAVE_SITE || SITE).replace(/\/?$/, '/');
  if (pack.provider === 'freemius') {
    const plan = freemiusPlans(env)[pack.id];
    const q = new URLSearchParams({ user_email: user.email, readonly_user: 'true', billing_cycle: 'lifetime', currency: pack.currency.toLowerCase() });
    return 'https://checkout.freemius.com/product/' + encodeURIComponent(env.FREEMIUS_PRODUCT_ID) + '/plan/' + encodeURIComponent(plan) + '/?' + q;
  }
  const methods = String(env.PAYMONGO_METHODS || 'gcash,paymaya,qrph,card').split(',').map((m) => m.trim()).filter(Boolean);
  const res = await f(PAYMONGO, {
    method: 'POST',
    headers: { Authorization: 'Basic ' + btoa(env.PAYMONGO_SECRET_KEY + ':'), 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      data: {
        attributes: {
          line_items: [{ name: 'Jobsave: ' + pack.credits + ' credits', amount: pack.amount, currency: pack.currency, quantity: 1 }],
          payment_method_types: methods,
          description: pack.credits + ' credits for writing cover letters, emails, interview notes and answers in Jobsave',
          success_url: site + 'thanks.html',
          cancel_url: site + 'thanks.html?cancelled',
          reference_number: crypto.randomUUID(),
          send_email_receipt: true,
          show_description: true,
          show_line_items: true,
          metadata: { user_id: user.id, pack: pack.id },
        },
      },
    }),
  });
  const answer = await res.json().catch(() => ({}));
  const session = answer && answer.data;
  if (!res.ok || !session || !session.id || !session.attributes || !session.attributes.checkout_url)
    throw new Error('PayMongo answered ' + res.status + ': ' + JSON.stringify(answer).slice(0, 300));
  await db.insert('checkouts', {
    id: session.id, provider: 'paymongo', user_id: user.id, pack: pack.id, credits: pack.credits, amount: pack.amount, currency: pack.currency,
  });
  return session.attributes.checkout_url;
}

/** PayMongo's Paymongo-Signature for this body: "t=…,te=…,li=…" (signing "<t>.<body>"), or a bare HMAC of the body. */
export async function paymongoSigned(header, raw, secret) {
  if (!header || !secret) return false;
  const parts = {};
  String(header).split(',').forEach((kv) => {
    const i = kv.indexOf('=');
    if (i > 0) parts[kv.slice(0, i).trim()] = kv.slice(i + 1).trim();
  });
  if (parts.t) {
    const expected = await hmacHex(secret, parts.t + '.' + raw);
    return sameText(parts.te, expected) || sameText(parts.li, expected);
  }
  return sameText(String(header).trim(), await hmacHex(secret, raw));
}

/** Freemius's x-signature: an HMAC of the body with the product's secret key. */
export async function freemiusSigned(header, raw, secret) {
  if (!header || !secret) return false;
  return sameText(String(header).trim().toLowerCase(), await hmacHex(secret, raw));
}

/**
 * jobsave-pay: the providers' webhooks, at …/functions/v1/jobsave-pay?provider=paymongo (or
 * freemius). A payment is recorded once (they may send it again) and its credits added. Anything
 * not a payment is acknowledged and ignored; a failure answers 500, so the provider tries again.
 */
export function createPayHandler({ env, fetch: f = fetch }) {
  const db = supabase(env, f);

  async function paymongo(req, raw) {
    if (!(await paymongoSigned(req.headers.get('paymongo-signature'), raw, env.PAYMONGO_WEBHOOK_SECRET)))
      return json(401, { error: 'Bad signature.' });
    const event = JSON.parse(raw);
    const a = (event && event.data && event.data.attributes) || {};
    if (a.type !== 'checkout_session.payment.paid') return json(200, { ignored: a.type || null });
    const session = a.data || {};
    const s = session.attributes || {};
    const payments = Array.isArray(s.payments) ? s.payments : [];
    const paid = payments.find((p) => p && p.attributes && p.attributes.status === 'paid') || payments[0] || {};
    const pa = paid.attributes || {};
    /* the checkout this server started; else what it put in the session's metadata */
    const rows = session.id ? await db.select('checkouts', 'id=eq.' + encodeURIComponent(session.id) + '&select=user_id,pack,credits') : [];
    let row = rows && rows[0];
    const meta = s.metadata || {};
    const metaPack = PACKS.find((p) => p.id === meta.pack);
    if (!row && metaPack) row = { user_id: meta.user_id || null, pack: metaPack.id, credits: metaPack.credits };
    const result = await db.rpc('ai_record_payment', {
      p_provider: 'paymongo',
      p_provider_id: String(session.id || paid.id || event.data.id),
      p_user: (row && row.user_id) || null,
      p_email: (pa.billing && pa.billing.email) || null,
      p_pack: (row && row.pack) || null,
      p_credits: (row && row.credits) || 0,
      p_amount: Number.isFinite(Number(pa.amount)) ? Number(pa.amount) : null,
      p_currency: pa.currency || 'PHP',
      p_livemode: typeof a.livemode === 'boolean' ? a.livemode : null,
    });
    return json(200, Object.assign({ ok: true }, result));
  }

  async function freemius(req, raw) {
    if (!(await freemiusSigned(req.headers.get('x-signature'), raw, env.FREEMIUS_SECRET_KEY))) return json(401, { error: 'Bad signature.' });
    const event = JSON.parse(raw);
    if (!event || event.type !== 'payment.created') return json(200, { ignored: (event && event.type) || null });
    const o = event.objects || {};
    const payment = o.payment || {};
    const email = String((o.user && o.user.email) || '').trim();
    const plan = String(payment.plan_id || (o.license && o.license.plan_id) || event.plan_id || '');
    const plans = freemiusPlans(env);
    const pack = PACKS.find((p) => p.provider === 'freemius' && plan && String(plans[p.id]) === plan);
    const user = email ? await db.rpc('ai_user_by_email', { p_email: email }) : null;
    const gross = Number(payment.gross);
    const result = await db.rpc('ai_record_payment', {
      p_provider: 'freemius',
      p_provider_id: String(payment.id || event.id),
      p_user: user || null,
      p_email: email || null,
      p_pack: pack ? pack.id : null,
      p_credits: pack ? pack.credits : 0,
      p_amount: Number.isFinite(gross) ? Math.round(gross * 100) : null,
      p_currency: String(payment.currency || 'usd').toUpperCase(),
      p_livemode: typeof payment.is_live === 'boolean' ? payment.is_live : null,
    });
    return json(200, Object.assign({ ok: true }, result));
  }

  return async function handle(req) {
    if (req.method !== 'POST') return json(405, { error: 'Use POST.' });
    const provider = new URL(req.url).searchParams.get('provider');
    const raw = await req.text();
    try {
      if (provider === 'paymongo') return await paymongo(req, raw);
      if (provider === 'freemius') return await freemius(req, raw);
      return json(404, { error: 'Unknown provider.' });
    } catch (e) {
      console.error('jobsave-pay', provider, e && e.message);
      return json(500, { error: 'Not recorded; send it again.' });
    }
  };
}
