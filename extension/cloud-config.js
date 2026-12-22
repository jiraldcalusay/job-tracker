/**
 * Jobsave extension: the Supabase project that keeps signed-in users' job lists (see the
 * README, "Saving to an account"). Both values are public by design: the database's row-level
 * security lets each signed-in user reach only their own jobs. Left empty, there is no sign-in
 * and jobs stay in the browser only.
 */
var JT_CLOUD = {
  url: 'https://dsfkqxplzobatxiwdacx.supabase.co',
  /* Project Settings > API Keys: the publishable key (or the legacy "anon" key), never a secret one */
  anonKey: 'sb_publishable_BuM80A5wqhsJHV0IU6XIBg_tWDO8WoX',
  /* true once the writing server is deployed (supabase/functions, README "Writing with AI"):
     cover letters and the rest, Settings > Resume, credits. False: none of it shows. */
  ai: true,
};
