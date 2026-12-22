// Jobsave's writing server: cover letters, follow-up and thank-you emails, interview notes and
// form answers, from the user's resume and the job's posting, paid for with credits. The logic is
// in ../_shared/ai-handler.mjs (tested in Node: test/ai-server.test.mjs); this file wires it to
// Deno and the Anthropic SDK. Deploy with --no-verify-jwt: the handler checks the user's token
// itself (see the README, "Writing with AI").
//
// Secrets: ANTHROPIC_API_KEY; optional JOBSAVE_AI_MODEL (default claude-opus-5-5),
// JOBSAVE_AI_EFFORT (default medium), JOBSAVE_AI_RESUME_EFFORT (default low), and for selling
// credits PAYMONGO_SECRET_KEY, PAYMONGO_METHODS, FREEMIUS_PRODUCT_ID, FREEMIUS_PLANS, JOBSAVE_SITE.

import Anthropic from "npm:@anthropic-ai/sdk";
import { createAiHandler } from "../_shared/ai-handler.mjs";

const env = Deno.env.toObject();
const anthropic = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });

Deno.serve(
  createAiHandler({
    env,
    fetch,
    // the request (model, effort, server-side fallbacks) is built in ../_shared/prompts.mjs
    claude: (params: Record<string, unknown>) => anthropic.beta.messages.create(params as never),
  }),
);
