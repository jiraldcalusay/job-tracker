/*
 * jobsave-ai: what the Jobsave page asks of its server, as a signed-in user (the access token of
 * the account the page signed in to). POST, JSON, { action, ... }:
 *   status   → { credits, costs, packs }        (the first call gives a new account its free credits)
 *   write    → { text, credits }                 a cover letter and the rest, from the resume and the job
 *   resume   → { text }                          a PDF resume read as plain text, personal details left out
 *   checkout → { url }                           the payment page for a pack of credits
 * Errors: { error, code } with an HTTP status; `credits` too when they're known.
 *
 * The credits for a text are taken before Claude is asked, and given back if it fails, so two
 * requests at once can't spend the same credit. Nothing sent is kept: the resume, the posting
 * and the text go to Claude and back to the page.
 */

import { KINDS, RESUME_DAILY, FREE_CREDITS, packsFor, costs } from './catalog.mjs';
import { writeRequest, resumeRequest, textOf, inputTokens, NOT_A_RESUME } from './prompts.mjs';
import { CORS, json, supabase } from './server.mjs';
import { startCheckout } from './pay.mjs';

const cap = (v, max) => String(v == null ? '' : v).trim().slice(0, max);

/** What a write request may contain, capped; the job's fields as the extension stores them. */
function writeInput(body) {
  const j = body.job && typeof body.job === 'object' ? body.job : {};
  const job = {};
  ['title', 'company', 'location', 'workSetup', 'salary', 'status', 'dateApplied', 'interviewDate', 'contactPerson'].forEach((k) => {
    job[k] = cap(j[k], 300);
  });
  job.description = cap(j.description, 12000);
  return { resume: cap(body.resume, 20000), job, note: cap(body.note, 600), question: cap(body.question, 400), interviewer: cap(body.interviewer, 120) };
}

/** `promise`, or an error after `ms` (the timer goes when it's settled). */
function withTimeout(promise, ms) {
  let timer;
  const late = new Promise((resolve, reject) => {
    timer = setTimeout(() => reject(new Error('timed out after ' + ms + ' ms')), ms);
  });
  return Promise.race([promise, late]).finally(() => clearTimeout(timer));
}

/**
 * deps: env (the function's environment), fetch, claude(params) → a Messages API reply (the
 * Anthropic SDK's beta.messages.create in index.ts), timeoutMs (Supabase ends a request after
 * 150 s; a slower reply is given up, and its credits given back).
 */
export function createAiHandler({ env, fetch: f = fetch, claude, timeoutMs = 140000 }) {
  const db = supabase(env, f);
  const cfg = {
    model: env.JOBSAVE_AI_MODEL || 'claude-opus-5-5',
    effort: env.JOBSAVE_AI_EFFORT || 'medium',
    resumeEffort: env.JOBSAVE_AI_RESUME_EFFORT || 'low',
  };
  const account = (user) => db.rpc('ai_account', { p_user: user.id, p_free: FREE_CREDITS });

  /** The credits for one use, or an error answer. */
  async function spend(user, kind, credits, daily) {
    const args = { p_user: user.id, p_kind: kind, p_credits: credits, p_daily: daily };
    let r = await db.rpc('ai_spend', args);
    if (r && r.error === 'account') {
      await account(user);
      r = await db.rpc('ai_spend', args);
    }
    if (r && r.error === 'credits') {
      const left = await account(user);
      return json(402, {
        error: left ? 'This needs ' + credits + ' credits; you have ' + left + '.' : 'You’re out of credits.',
        code: 'credits',
        credits: left,
      });
    }
    if (r && r.error === 'limit') return json(429, { error: 'That’s as many as one day allows. Try again tomorrow.', code: 'limit' });
    if (!r || !r.use) throw new Error('ai_spend answered ' + JSON.stringify(r));
    return r;
  }

  const finish = (use, ok, model, usage) =>
    db.rpc('ai_finish', {
      p_use: use.use,
      p_ok: ok,
      p_model: model || null,
      p_input: inputTokens(usage),
      p_output: usage ? usage.output_tokens || 0 : null,
    });

  /** Ask Claude; the reply's text, or an error answer (the use's credits given back). */
  async function ask(use, params) {
    let message;
    try {
      message = await withTimeout(Promise.resolve().then(() => claude(params)), timeoutMs);
    } catch (e) {
      console.error('claude', e && e.message);
      const credits = await finish(use, false, params.model, null);
      return { answer: json(502, { error: 'Writing didn’t work just now. No credit was used; try again in a minute.', code: 'failed', credits }) };
    }
    const text = message && message.stop_reason !== 'refusal' ? textOf(message) : '';
    if (!text) {
      const credits = await finish(use, false, message && message.model, message && message.usage);
      const refused = message && message.stop_reason === 'refusal';
      return {
        answer: json(refused ? 422 : 502, {
          error: refused ? 'This couldn’t be written. No credit was used.' : 'Writing didn’t work just now. No credit was used; try again in a minute.',
          code: refused ? 'refused' : 'failed',
          credits,
        }),
      };
    }
    return { text, message };
  }

  async function status(user) {
    const credits = await account(user);
    const packs = packsFor(env).map((p) => ({ id: p.id, credits: p.credits, amount: p.amount, currency: p.currency }));
    return json(200, { credits, costs: costs(), packs });
  }

  async function write(user, body) {
    const kind = String(body.kind || '');
    const spec = Object.prototype.hasOwnProperty.call(KINDS, kind) ? KINDS[kind] : null;
    if (!spec) return json(400, { error: 'That kind of text isn’t known.', code: 'kind' });
    const input = writeInput(body);
    if (input.resume.length < 150) return json(400, { error: 'Add your resume first (Settings > Resume).', code: 'resume' });
    if (!input.job.title && !input.job.company) return json(400, { error: 'Give this job a title or a company first.', code: 'job' });
    if (spec.posting && input.job.description.length < 80)
      return json(400, { error: 'Paste the job’s posting first (Job details > Posting).', code: 'posting' });
    if (kind === 'answer' && !input.question) return json(400, { error: 'Type the question first.', code: 'question' });
    const use = await spend(user, kind, spec.credits, spec.daily);
    if (use instanceof Response) return use;
    const got = await ask(use, writeRequest(kind, input, cfg));
    if (got.answer) return got.answer;
    const credits = await finish(use, true, got.message.model, got.message.usage);
    return json(200, { text: got.text, credits });
  }

  async function readResume(user, body) {
    const pdf = typeof body.pdf === 'string' ? body.pdf.replace(/\s+/g, '') : '';
    if (!pdf || !/^[A-Za-z0-9+/]+=*$/.test(pdf)) return json(400, { error: 'That file couldn’t be read.', code: 'file' });
    if (pdf.length > 6000000) return json(413, { error: 'That file is too big. Use a PDF under 4 MB, or paste your resume’s text.', code: 'size' });
    const use = await spend(user, 'resume', 0, RESUME_DAILY);
    if (use instanceof Response) return use;
    const got = await ask(use, resumeRequest(pdf, cfg));
    if (got.answer) return got.answer;
    const isResume = got.text !== NOT_A_RESUME;
    await finish(use, isResume, got.message.model, got.message.usage);
    if (!isResume) return json(422, { error: 'That file doesn’t look like a resume.', code: 'not-resume' });
    return json(200, { text: got.text });
  }

  async function checkout(user, body) {
    const pack = packsFor(env).find((p) => p.id === body.pack);
    if (!pack) return json(400, { error: 'That pack isn’t on sale.', code: 'pack' });
    if (pack.provider === 'freemius' && !user.email) return json(400, { error: 'Your account has no email address.', code: 'email' });
    await account(user); /* so the credits have somewhere to go */
    try {
      return json(200, { url: await startCheckout(pack, user, { env, fetch: f, db }) });
    } catch (e) {
      console.error('checkout', e && e.message);
      return json(502, { error: 'The payment page couldn’t be opened. Try again in a minute.', code: 'checkout' });
    }
  }

  return async function handle(req) {
    if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
    if (req.method !== 'POST') return json(405, { error: 'Use POST.' });
    try {
      const user = await db.user(req.headers.get('authorization'));
      if (!user) return json(401, { error: 'Sign in again to use your credits.', code: 'signin' });
      let body;
      try {
        body = await req.json();
      } catch {
        body = null;
      }
      const action = body && body.action;
      if (action === 'status') return await status(user);
      if (action === 'write') return await write(user, body);
      if (action === 'resume') return await readResume(user, body);
      if (action === 'checkout') return await checkout(user, body);
      return json(400, { error: 'That request wasn’t understood.', code: 'action' });
    } catch (e) {
      console.error('jobsave-ai', e && e.message);
      return json(500, { error: 'Something went wrong on Jobsave’s server. Try again in a minute.', code: 'server' });
    }
  };
}
