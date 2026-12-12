// Plan tiers and the server-side task caps that go with them.
// Limits follow the business plan: Starter 50, Pro 200, Unlimited uncapped.

import { getSubscriptionForUser, getTaskUsageCount, incrementTaskUsage } from "./db";

export type Tier = "starter" | "pro" | "unlimited";

export const TIERS: Tier[] = ["starter", "pro", "unlimited"];

export const TASK_LIMITS: Record<Tier, number> = {
  starter: 50,
  pro: 200,
  unlimited: Number.POSITIVE_INFINITY,
};

export const DEFAULT_TIER: Tier = "starter";

export function isTier(value: unknown): value is Tier {
  return typeof value === "string" && (TIERS as string[]).includes(value);
}

/** Plan statuses that may use the product. */
const USABLE_STATUSES = new Set(["active", "trialing"]);

export interface Allowance {
  allowed: boolean;
  tier: Tier;
  status: string;
  used: number;
  limit: number;
  remaining: number;
  reason?: string;
}

export function getEffectivePlan(userId: string): { tier: Tier; status: string } {
  const sub = getSubscriptionForUser(userId);
  const tier = sub && isTier(sub.tier) ? sub.tier : DEFAULT_TIER;
  const status = sub?.status || "active";
  return { tier, status };
}

/**
 * Server-side gate for anything that consumes a task.
 * Unlimited plans never hit the cap; inactive plans are refused outright.
 */
export function checkTaskAllowance(userId: string): Allowance {
  const { tier, status } = getEffectivePlan(userId);
  const limit = TASK_LIMITS[tier];
  const used = getTaskUsageCount(userId);

  if (!USABLE_STATUSES.has(status)) {
    return {
      allowed: false,
      tier,
      status,
      used,
      limit,
      remaining: 0,
      reason: `Your ${tier} plan is ${status}. No tasks can run until the plan is active again — reactivate in Billing.`,
    };
  }

  if (used >= limit) {
    return {
      allowed: false,
      tier,
      status,
      used,
      limit,
      remaining: 0,
      reason: `You have used all ${limit} tasks included in the ${tier} plan this month. Upgrade in Billing to keep going, or wait for the monthly reset.`,
    };
  }

  return {
    allowed: true,
    tier,
    status,
    used,
    limit,
    remaining: limit - used,
  };
}

/** Count one completed task against the user's monthly allowance. */
export function recordTaskUse(userId: string): number {
  return incrementTaskUsage(userId);
}
