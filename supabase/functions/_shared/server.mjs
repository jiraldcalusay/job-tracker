/*
 * What both Edge Functions share: answers with CORS (the Jobsave page calls from its
 * chrome-extension:// address), the project's own API (auth and database, with its secret key),
 * and HMAC signatures for the payment providers' webhooks. Plain JavaScript, so Node's tests
 * import it too (test/ai-server.test.mjs).
 */

export const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

export function json(status, body) {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
}

/* SUPABASE_SECRET_KEYS and SUPABASE_PUBLISHABLE_KEYS are JSON ({"default": "sb_..."}); older
   projects have SUPABASE_SERVICE_ROLE_KEY and SUPABASE_ANON_KEY */
function keyOf(list, legacy) {
  try {
    const keys = JSON.parse(list || '{}');
    const key = keys.default || Object.values(keys)[0];
    if (key) return String(key);
  } catch {
    /* fall back to the older key */
  }
  return legacy || '';
}

/**
 * The project's auth and database, as the server: `user(authorization)` checks a signed-in
 * user's token; the rest use the secret key (which bypasses row-level security). A new secret
 * key (sb_secret_...) goes in `apikey` only; an older service_role key, a JWT, also as Bearer.
 */
export function supabase(env, f = fetch) {
  const url = String(env.SUPABASE_URL || '').replace(/\/+$/, '');
  const secret = keyOf(env.SUPABASE_SECRET_KEYS, env.SUPABASE_SERVICE_ROLE_KEY);
  const publishable = keyOf(env.SUPABASE_PUBLISHABLE_KEYS, env.SUPABASE_ANON_KEY) || secret;
  const asServer = () => (secret.startsWith('sb_') ? { apikey: secret } : { apikey: secret, Authorization: 'Bearer ' + secret });
  const call = async (path, opts) => {
    const res = await f(url + path, opts);
    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      throw new Error(path.split('?')[0] + ' answered ' + res.status + ': ' + detail.slice(0, 300));
    }
    const text = await res.text();
    return text ? JSON.parse(text) : null;
  };
  return {
    /** The signed-in user ({ id, email }) whose token this is, or null. */
    async user(authorization) {
      if (!/^Bearer \S+$/.test(String(authorization || ''))) return null;
      const res = await f(url + '/auth/v1/user', { headers: { apikey: publishable, Authorization: authorization } });
      if (!res.ok) return null;
      const user = await res.json();
      return user && user.id ? { id: String(user.id), email: String(user.email || '') } : null;
    },
    rpc: (name, args) => call('/rest/v1/rpc/' + name, {
      method: 'POST',
      headers: { ...asServer(), 'Content-Type': 'application/json' },
      body: JSON.stringify(args),
    }),
    select: (table, query) => call('/rest/v1/' + table + '?' + query, { headers: asServer() }),
    insert: (table, row) => call('/rest/v1/' + table, {
      method: 'POST',
      headers: { ...asServer(), 'Content-Type': 'application/json', Prefer: 'return=minimal' },
      body: JSON.stringify(row),
    }),
  };
}

/** HMAC-SHA256 of `text` with `key`, in lowercase hex. */
export async function hmacHex(key, text) {
  const enc = new TextEncoder();
  const k = await crypto.subtle.importKey('raw', enc.encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', k, enc.encode(text)));
  return Array.from(sig, (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Equal strings, compared in a time that doesn't depend on where they differ. */
export function sameText(a, b) {
  a = String(a || '');
  b = String(b || '');
  if (!a || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
