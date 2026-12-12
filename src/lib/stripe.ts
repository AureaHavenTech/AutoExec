// Stripe helpers for the payment → plan loop.
//
// Deliberately dependency-free: the webhook signature is verified with
// Node's crypto (HMAC-SHA256, timing-safe compare), and the two Stripe API
// calls we need (fetching a subscription's price) use fetch.
//
// Honesty rules baked in here:
//  - No STRIPE_WEBHOOK_SECRET  → nothing is verified, nothing is granted.
//  - A price we cannot map to a tier → no plan is granted.

import crypto from "crypto";
import { type Tier, isTier } from "./plans";

const SIGNATURE_TOLERANCE_SECONDS = 300;

/** price ID → tier, from the environment. Empty when the owner hasn't set them. */
export function getPriceTierMap(): Record<string, Tier> {
  const map: Record<string, Tier> = {};
  const pairs: Array<[string | undefined, Tier]> = [
    [process.env.STRIPE_PRICE_STARTER, "starter"],
    [process.env.STRIPE_PRICE_PRO, "pro"],
    [process.env.STRIPE_PRICE_UNLIMITED, "unlimited"],
  ];
  for (const [priceId, tier] of pairs) {
    const id = (priceId || "").trim();
    if (id) map[id] = tier;
  }
  return map;
}

export function tierForPriceId(priceId?: string | null): Tier | null {
  if (!priceId) return null;
  return getPriceTierMap()[priceId] || null;
}

/** Tier named in metadata (set on a Stripe Payment Link or Checkout Session). */
export function tierForMetadata(metadata: any): Tier | null {
  const raw = metadata?.tier ?? metadata?.plan ?? null;
  const value = typeof raw === "string" ? raw.trim().toLowerCase() : raw;
  return isTier(value) ? value : null;
}

export function isWebhookConfigured(): boolean {
  return !!process.env.STRIPE_WEBHOOK_SECRET;
}

export interface SignatureResult {
  valid: boolean;
  reason?: string;
}

/**
 * Verify a `Stripe-Signature` header against the raw request body.
 * Header shape: t=<unix seconds>,v1=<hex hmac>[,v1=<hex hmac>...]
 */
export function verifyStripeSignature(
  payload: string,
  signatureHeader: string | null | undefined,
  secret: string,
  toleranceSeconds: number = SIGNATURE_TOLERANCE_SECONDS
): SignatureResult {
  if (!secret) return { valid: false, reason: "STRIPE_WEBHOOK_SECRET is not set." };
  if (!signatureHeader) return { valid: false, reason: "Missing Stripe-Signature header." };

  let timestamp: string | undefined;
  const signatures: string[] = [];

  for (const part of signatureHeader.split(",")) {
    const [key, ...rest] = part.trim().split("=");
    const value = rest.join("=");
    if (key === "t") timestamp = value;
    else if (key === "v1") signatures.push(value);
  }

  if (!timestamp || signatures.length === 0) {
    return { valid: false, reason: "Malformed Stripe-Signature header." };
  }

  const timestampSeconds = Number(timestamp);
  if (!Number.isFinite(timestampSeconds)) {
    return { valid: false, reason: "Malformed signature timestamp." };
  }
  const age = Math.abs(Math.floor(Date.now() / 1000) - timestampSeconds);
  if (age > toleranceSeconds) {
    return { valid: false, reason: "Signature timestamp is outside the tolerance window." };
  }

  const expected = crypto
    .createHmac("sha256", secret)
    .update(`${timestamp}.${payload}`, "utf8")
    .digest("hex");

  const expectedBuffer = Buffer.from(expected, "utf8");
  for (const candidate of signatures) {
    const candidateBuffer = Buffer.from(candidate, "utf8");
    if (
      candidateBuffer.length === expectedBuffer.length &&
      crypto.timingSafeEqual(candidateBuffer, expectedBuffer)
    ) {
      return { valid: true };
    }
  }

  return { valid: false, reason: "Signature does not match the payload." };
}

/** Stripe subscription/invoice status → the status we store and enforce on. */
export function mapStripeStatus(status?: string | null): "active" | "past_due" | "canceled" {
  switch (status) {
    case "active":
    case "trialing":
      return "active";
    case "canceled":
    case "incomplete_expired":
      return "canceled";
    case "past_due":
    case "unpaid":
    case "incomplete":
      return "past_due";
    default:
      return "active";
  }
}

export function stripePeriodEndIso(subscription: any): string | null {
  const seconds =
    subscription?.current_period_end ??
    subscription?.items?.data?.[0]?.current_period_end ??
    null;
  if (typeof seconds !== "number") return null;
  return new Date(seconds * 1000).toISOString();
}

/**
 * Fetch a subscription from the Stripe API so we can read its price ID.
 * Checkout sessions don't include line items by default, so this is how we
 * map a payment-link purchase to a tier. Returns null when the secret key
 * is absent or the call fails — callers must handle "unknown price" honestly.
 */
export async function fetchStripeSubscription(subscriptionId: string): Promise<any | null> {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key || !subscriptionId) return null;

  try {
    const res = await fetch(`https://api.stripe.com/v1/subscriptions/${encodeURIComponent(subscriptionId)}`, {
      headers: {
        Authorization: `Bearer ${key}`,
        "Stripe-Version": "2024-06-20",
      },
      cache: "no-store",
    });
    if (!res.ok) {
      console.error(`[stripe] subscription fetch failed (${res.status}) for ${subscriptionId}`);
      return null;
    }
    return await res.json();
  } catch (error: any) {
    console.error("[stripe] subscription fetch error:", error?.message || error);
    return null;
  }
}

export function priceIdFromSubscription(subscription: any): string | null {
  return subscription?.items?.data?.[0]?.price?.id || null;
}

export function priceIdFromSession(session: any): string | null {
  return (
    session?.line_items?.data?.[0]?.price?.id ||
    session?.items?.data?.[0]?.price?.id ||
    session?.display_items?.[0]?.price?.id ||
    null
  );
}
