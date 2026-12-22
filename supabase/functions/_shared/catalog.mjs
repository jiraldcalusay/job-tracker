/*
 * Jobsave's writing with AI: what each kind of text costs, the credits a new account gets, the
 * most of each a user can ask for in a day, and the packs of credits for sale. Prices are here
 * only: the extension shows what the server sends (the "status" action). Amounts are in the
 * currency's smallest unit: centavos for PHP, cents for USD.
 */

export const FREE_CREDITS = 3;

/* `posting`: needs the job's posting text (the emails can do without it) */
export const KINDS = {
  letter: { credits: 1, daily: 40, posting: true },
  prep: { credits: 2, daily: 20, posting: true },
  followUp: { credits: 1, daily: 40, posting: false },
  thankYou: { credits: 1, daily: 40, posting: false },
  answer: { credits: 1, daily: 100, posting: true },
};

/* reading a PDF resume costs no credit, but only so many times a day */
export const RESUME_DAILY = 10;

/* PayMongo in the Philippines (GCash, Maya, QR Ph, cards), Freemius elsewhere (US dollars) */
export const PACKS = [
  { id: 'ph10', provider: 'paymongo', credits: 10, amount: 4900, currency: 'PHP' },
  { id: 'ph35', provider: 'paymongo', credits: 35, amount: 14900, currency: 'PHP' },
  { id: 'ph90', provider: 'paymongo', credits: 90, amount: 34900, currency: 'PHP' },
  { id: 'us40', provider: 'freemius', credits: 40, amount: 500, currency: 'USD' },
  { id: 'us110', provider: 'freemius', credits: 110, amount: 1200, currency: 'USD' },
];

/** FREEMIUS_PLANS: a Freemius plan for each pack sold there, as {"us40": "<plan id>", ...}. */
export function freemiusPlans(env) {
  try {
    const plans = JSON.parse(env.FREEMIUS_PLANS || '{}');
    return plans && typeof plans === 'object' ? plans : {};
  } catch {
    return {};
  }
}

/** The packs on sale with what's set up: PayMongo's secret key; Freemius's product and the pack's plan. */
export function packsFor(env) {
  const plans = freemiusPlans(env);
  return PACKS.filter((p) => (p.provider === 'paymongo' ? !!env.PAYMONGO_SECRET_KEY : !!(env.FREEMIUS_PRODUCT_ID && plans[p.id])));
}

/** What each kind costs, as the extension shows it. */
export function costs() {
  return Object.fromEntries(Object.entries(KINDS).map(([kind, k]) => [kind, k.credits]));
}
