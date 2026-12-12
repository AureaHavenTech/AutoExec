// Stripe webhook — the revenue loop.
//
// checkout.session.completed      → grant the plan the customer paid for
// customer.subscription.updated   → keep tier / status in step with Stripe
// customer.subscription.deleted   → plan stops being usable (status: canceled)
//
// Nothing is granted unless the signature verifies against
// STRIPE_WEBHOOK_SECRET. With the key absent this route refuses with 503 and
// says so — it never invents an upgrade.

import { NextRequest, NextResponse } from "next/server";
import { grantPlan, findSubscriptionByStripeCustomerId, findSubscriptionByStripeSubscriptionId } from "@/lib/db";
import { isTier } from "@/lib/plans";
import {
  fetchStripeSubscription,
  getPriceTierMap,
  isWebhookConfigured,
  mapStripeStatus,
  priceIdFromSession,
  priceIdFromSubscription,
  stripePeriodEndIso,
  tierForMetadata,
  tierForPriceId,
  verifyStripeSignature,
} from "@/lib/stripe";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Stripe retries deliveries; keep the same event from being applied twice.
const processedEvents = new Set<string>();
const MAX_TRACKED_EVENTS = 500;

function alreadyProcessed(eventId: string): boolean {
  if (!eventId) return false;
  if (processedEvents.has(eventId)) return true;
  processedEvents.add(eventId);
  if (processedEvents.size > MAX_TRACKED_EVENTS) {
    const oldest = processedEvents.values().next().value;
    if (oldest) processedEvents.delete(oldest);
  }
  return false;
}

function idOf(value: any): string | null {
  if (!value) return null;
  if (typeof value === "string") return value;
  if (typeof value === "object" && typeof value.id === "string") return value.id;
  return null;
}

/** GET — configuration state, so the owner can see what is still missing. */
export async function GET() {
  const configured = isWebhookConfigured();
  const mapped = getPriceTierMap();
  return NextResponse.json({
    endpoint: "/api/webhook/stripe",
    configured,
    signatureVerification: configured ? "STRIPE_WEBHOOK_SECRET is set" : "STRIPE_WEBHOOK_SECRET is missing",
    priceIdsMapped: Object.values(mapped),
    missing:
      (configured ? [] : ["STRIPE_WEBHOOK_SECRET"]).concat(
        Object.keys(mapped).length === 0
          ? ["STRIPE_PRICE_STARTER / STRIPE_PRICE_PRO / STRIPE_PRICE_UNLIMITED"]
          : []
      ),
    message: configured
      ? "Ready to verify Stripe events. Unmapped prices are refused, not guessed."
      : "Stripe is not configured on this deployment. No payment can be turned into a plan until STRIPE_WEBHOOK_SECRET is set.",
  });
}

export async function POST(request: NextRequest) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret) {
    console.error("[stripe-webhook] refused: STRIPE_WEBHOOK_SECRET is not set");
    return NextResponse.json(
      {
        received: false,
        configured: false,
        error:
          "Stripe is not configured on this deployment: STRIPE_WEBHOOK_SECRET is missing, so this event was not verified and no plan was granted.",
      },
      { status: 503 }
    );
  }

  const rawBody = await request.text();
  const signature = request.headers.get("stripe-signature");
  const verdict = verifyStripeSignature(rawBody, signature, secret);

  if (!verdict.valid) {
    console.error("[stripe-webhook] signature rejected:", verdict.reason);
    return NextResponse.json(
      { received: false, error: "Stripe signature verification failed. No plan was granted.", reason: verdict.reason },
      { status: 400 }
    );
  }

  let event: any;
  try {
    event = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ received: false, error: "Invalid JSON payload." }, { status: 400 });
  }

  if (event?.id && alreadyProcessed(event.id)) {
    return NextResponse.json({ received: true, duplicate: true, eventId: event.id });
  }

  try {
    switch (event?.type) {
      case "checkout.session.completed":
        return await handleCheckoutCompleted(event);
      case "customer.subscription.updated":
      case "customer.subscription.deleted":
        return await handleSubscriptionChange(event);
      default:
        return NextResponse.json({ received: true, handled: false, reason: `Event type ${event?.type} is not used by this endpoint.` });
    }
  } catch (error: any) {
    console.error("[stripe-webhook] handler error:", error?.message || error);
    // 500 so Stripe retries a delivery we genuinely failed to process.
    return NextResponse.json(
      { received: false, error: "The event could not be processed. No plan was granted by this attempt." },
      { status: 500 }
    );
  }
}

async function handleCheckoutCompleted(event: any) {
  const session = event.data?.object || {};
  const customerId = idOf(session.customer);
  const subscriptionId = idOf(session.subscription);
  const email =
    session.customer_details?.email ||
    session.customer_email ||
    session.customer_details?.email_address ||
    null;

  // Paid? For subscription checkouts Stripe sets payment_status to 'paid' or
  // 'no_payment_required' (trials); anything else is not a completed sale yet.
  const paymentStatus = session.payment_status;
  if (paymentStatus && !["paid", "no_payment_required"].includes(paymentStatus)) {
    return NextResponse.json({
      received: true,
      handled: false,
      reason: `Checkout completed with payment_status=${paymentStatus}; no plan granted until payment succeeds.`,
    });
  }

  // Tier from: session metadata → price on the session → price on the subscription.
  let tier = tierForMetadata(session.metadata) || tierForPriceId(priceIdFromSession(session));
  let subscription: any = null;

  if (!tier && subscriptionId) {
    subscription = await fetchStripeSubscription(subscriptionId);
    if (subscription) {
      tier = tierForPriceId(priceIdFromSubscription(subscription)) || tierForMetadata(subscription.metadata);
    }
  }

  if (!tier) {
    console.error(
      `[stripe-webhook] paid checkout ${session.id} could not be mapped to a plan (customer=${customerId}, email=${email})`
    );
    return NextResponse.json({
      received: true,
      handled: false,
      reason:
        "The payment was verified, but its price is not mapped to a plan. Set STRIPE_PRICE_STARTER / STRIPE_PRICE_PRO / STRIPE_PRICE_UNLIMITED to the Stripe price IDs (or add tier=starter|pro|unlimited to the payment link's metadata). No plan was granted.",
    });
  }

  const status = subscription ? mapStripeStatus(subscription.status) : "active";
  const grant = grantPlan({
    tier,
    status,
    email,
    stripeCustomerId: customerId,
    stripeSubscriptionId: subscriptionId,
    currentPeriodEnd: subscription ? stripePeriodEndIso(subscription) : null,
  });

  if (grant.applied) {
    console.log(`[stripe-webhook] granted ${tier} to user ${grant.userId} (${email})`);
  } else {
    console.log(`[stripe-webhook] ${tier} held for ${email || "unknown email"}: ${grant.reason}`);
  }

  return NextResponse.json({
    received: true,
    handled: grant.applied || !!grant.pending,
    tier,
    status,
    grantedTo: grant.applied ? grant.userId : null,
    pendingForEmail: grant.pending ? grant.email : null,
    reason: grant.reason,
  });
}

async function handleSubscriptionChange(event: any) {
  const subscription = event.data?.object || {};
  const subscriptionId = idOf(subscription.id) || idOf(subscription);
  const customerId = idOf(subscription.customer);

  const existing =
    (subscriptionId ? findSubscriptionByStripeSubscriptionId(subscriptionId) : undefined) ||
    (customerId ? findSubscriptionByStripeCustomerId(customerId) : undefined);

  let tier =
    tierForPriceId(priceIdFromSubscription(subscription)) || tierForMetadata(subscription.metadata);
  if (!tier && existing && isTier(existing.tier)) tier = existing.tier;

  if (!tier) {
    console.error(
      `[stripe-webhook] ${event.type} for subscription ${subscriptionId} could not be mapped to a plan`
    );
    return NextResponse.json({
      received: true,
      handled: false,
      reason:
        "The subscription's price is not mapped to a plan. Set STRIPE_PRICE_STARTER / STRIPE_PRICE_PRO / STRIPE_PRICE_UNLIMITED to the Stripe price IDs. No plan was changed.",
    });
  }

  const status =
    event.type === "customer.subscription.deleted"
      ? "canceled"
      : mapStripeStatus(subscription.status);

  const grant = grantPlan({
    tier,
    status,
    userId: existing?.user_id || null,
    email: existing ? null : subscription.customer_email || null,
    stripeCustomerId: customerId,
    stripeSubscriptionId: subscriptionId,
    currentPeriodEnd: stripePeriodEndIso(subscription),
  });

  return NextResponse.json({
    received: true,
    handled: grant.applied,
    tier,
    status,
    grantedTo: grant.applied ? grant.userId : null,
    reason: grant.reason,
  });
}
