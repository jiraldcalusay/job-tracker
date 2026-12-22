// Jobsave's payment webhooks: PayMongo and Freemius report payments here, and the credits bought
// are added to the user's balance (once, however often a payment is reported). The logic is in
// ../_shared/pay.mjs (tested in Node: test/ai-server.test.mjs). Deploy with --no-verify-jwt: the
// providers sign their requests instead (see the README, "Writing with AI").
//
// Webhook addresses: …/functions/v1/jobsave-pay?provider=paymongo and ?provider=freemius.
// Secrets: PAYMONGO_WEBHOOK_SECRET (the webhook's whsk_… key), FREEMIUS_SECRET_KEY (the
// product's secret key), FREEMIUS_PLANS.

import { createPayHandler } from "../_shared/pay.mjs";

Deno.serve(createPayHandler({ env: Deno.env.toObject(), fetch }));
