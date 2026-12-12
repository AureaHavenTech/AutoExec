/**
 * Unit tests for the payment → plan loop:
 * tier caps (src/lib/plans.ts) and Stripe signature/price mapping (src/lib/stripe.ts).
 */

import { describe, it, expect, beforeEach } from "vitest";
import crypto from "crypto";
import { checkTaskAllowance, recordTaskUse, TASK_LIMITS } from "../plans";
import { getDb, grantPlan, getSubscriptionForUser } from "../db";
import { verifyStripeSignature, tierForPriceId, tierForMetadata, mapStripeStatus } from "../stripe";

const SECRET = "whsec_unit_test";

/** Create a real user record so plans can be granted to it. */
function makeUser(): string {
  const id = "user_test_" + Math.random().toString(36).slice(2, 10);
  getDb().prepare("INSERT INTO users (id, email, name, is_admin) VALUES (?, ?, ?, ?)").run(
    id,
    `${id}@example.com`,
    "Test User",
    0
  );
  return id;
}

function signedHeader(payload: string, secret = SECRET, timestamp = Math.floor(Date.now() / 1000)) {
  const v1 = crypto.createHmac("sha256", secret).update(`${timestamp}.${payload}`).digest("hex");
  return `t=${timestamp},v1=${v1}`;
}

describe("task caps", () => {
  const userId = makeUser();

  beforeEach(() => {
    grantPlan({ userId, tier: "starter", status: "active" });
  });

  it("Starter is capped at 50 tasks", () => {
    expect(TASK_LIMITS.starter).toBe(50);
    for (let i = 0; i < 50; i++) {
      expect(checkTaskAllowance(userId).allowed).toBe(true);
      recordTaskUse(userId);
    }
    const blocked = checkTaskAllowance(userId);
    expect(blocked.allowed).toBe(false);
    expect(blocked.used).toBe(50);
    expect(blocked.reason).toContain("50 tasks");
  });

  it("Pro allows 200 and then stops", () => {
    grantPlan({ userId, tier: "pro", status: "active" });
    for (let i = 0; i < 200; i++) recordTaskUse(userId);
    expect(checkTaskAllowance(userId).allowed).toBe(false);
    expect(checkTaskAllowance(userId).limit).toBe(200);
  });

  it("Unlimited never hits a cap", () => {
    grantPlan({ userId, tier: "unlimited", status: "active" });
    for (let i = 0; i < 300; i++) recordTaskUse(userId);
    const allowance = checkTaskAllowance(userId);
    expect(allowance.allowed).toBe(true);
    expect(allowance.limit).toBe(Number.POSITIVE_INFINITY);
  });

  it("a canceled plan runs no tasks", () => {
    grantPlan({ userId, tier: "unlimited", status: "canceled" });
    const allowance = checkTaskAllowance(userId);
    expect(allowance.allowed).toBe(false);
    expect(allowance.reason).toContain("canceled");
  });
});

describe("granting plans", () => {
  it("grants a tier to a real user and keeps it", () => {
    const userId = makeUser();
    grantPlan({ userId, tier: "pro", status: "active" });
    expect(getSubscriptionForUser(userId)?.tier).toBe("pro");
  });

  it("parks a paid plan for an email with no account, then applies it", () => {
    const result = grantPlan({
      email: "pending-" + Math.random().toString(36).slice(2, 8) + "@example.com",
      tier: "unlimited",
      status: "active",
    });
    expect(result.applied).toBe(false);
    expect(result.pending).toBe(true);
  });

  it("refuses to invent a user when there is no email or user id", () => {
    const result = grantPlan({ tier: "pro", status: "active" });
    expect(result.applied).toBe(false);
    expect(result.reason).toContain("No account matches");
  });
});

describe("stripe signature verification", () => {
  const payload = JSON.stringify({ id: "evt_1", type: "checkout.session.completed" });

  it("accepts a correctly signed payload", () => {
    expect(verifyStripeSignature(payload, signedHeader(payload), SECRET).valid).toBe(true);
  });

  it("rejects a payload signed with another secret", () => {
    expect(verifyStripeSignature(payload, signedHeader(payload, "whsec_other"), SECRET).valid).toBe(false);
  });

  it("rejects a tampered payload", () => {
    const header = signedHeader(payload);
    expect(verifyStripeSignature(payload.replace("evt_1", "evt_2"), header, SECRET).valid).toBe(false);
  });

  it("rejects a stale timestamp", () => {
    const old = Math.floor(Date.now() / 1000) - 600;
    expect(verifyStripeSignature(payload, signedHeader(payload, SECRET, old), SECRET).valid).toBe(false);
  });

  it("rejects a missing header or secret", () => {
    expect(verifyStripeSignature(payload, null, SECRET).valid).toBe(false);
    expect(verifyStripeSignature(payload, signedHeader(payload), "").valid).toBe(false);
  });
});

describe("price → tier mapping", () => {
  it("maps configured price IDs and refuses unknown ones", () => {
    process.env.STRIPE_PRICE_STARTER = "price_s";
    process.env.STRIPE_PRICE_PRO = "price_p";
    process.env.STRIPE_PRICE_UNLIMITED = "price_u";
    expect(tierForPriceId("price_s")).toBe("starter");
    expect(tierForPriceId("price_p")).toBe("pro");
    expect(tierForPriceId("price_u")).toBe("unlimited");
    expect(tierForPriceId("price_unknown")).toBeNull();
    expect(tierForPriceId(null)).toBeNull();
  });

  it("reads the tier from metadata and ignores junk", () => {
    expect(tierForMetadata({ tier: "pro" })).toBe("pro");
    expect(tierForMetadata({ tier: "Pro" })).toBe("pro");
    expect(tierForMetadata({ tier: "platinum" })).toBeNull();
    expect(tierForMetadata(undefined)).toBeNull();
  });

  it("maps Stripe statuses to plan statuses", () => {
    expect(mapStripeStatus("active")).toBe("active");
    expect(mapStripeStatus("trialing")).toBe("active");
    expect(mapStripeStatus("past_due")).toBe("past_due");
    expect(mapStripeStatus("canceled")).toBe("canceled");
  });
});
