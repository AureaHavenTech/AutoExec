import { NextRequest, NextResponse } from "next/server";
import { getSession, getSubscriptionForUser } from "@/lib/db";
import { TASK_LIMITS, checkTaskAllowance, getEffectivePlan } from "@/lib/plans";

export const dynamic = "force-dynamic";

function sessionUserId(request: NextRequest): string | null {
  const token = request.cookies.get("session_token")?.value;
  if (!token) return null;
  const session = getSession(token);
  return session?.userId || null;
}

// GET /api/subscriptions — the signed-in user's real plan and usage.
export async function GET(request: NextRequest) {
  const userId = sessionUserId(request);
  if (!userId) {
    return NextResponse.json(
      { success: false, error: "Sign in to see your plan." },
      { status: 401 }
    );
  }

  const sub = getSubscriptionForUser(userId);
  const { tier, status } = getEffectivePlan(userId);
  const allowance = checkTaskAllowance(userId);
  const limit = TASK_LIMITS[tier];

  return NextResponse.json({
    success: true,
    subscription: {
      tier,
      status,
      current_period_end: sub?.current_period_end || null,
      stripe_customer_id: sub?.stripe_customer_id || null,
      stripe_subscription_id: sub?.stripe_subscription_id || null,
    },
    usage: {
      tasks_used: allowance.used,
      tasks_limit: Number.isFinite(limit) ? limit : null,
      tasks_remaining: Number.isFinite(limit) ? allowance.remaining : null,
    },
  });
}

// POST /api/subscriptions — deliberately does NOT change a plan.
// Plans are granted only by Stripe after a completed payment
// (see /api/webhook/stripe). Anything else would be a fake upgrade.
export async function POST(request: NextRequest) {
  const userId = sessionUserId(request);
  if (!userId) {
    return NextResponse.json(
      { success: false, error: "Sign in to manage your plan." },
      { status: 401 }
    );
  }

  let body: any = {};
  try {
    body = await request.json();
  } catch {
    body = {};
  }

  const requestedTier = typeof body?.tier === "string" ? body.tier : "unknown";

  return NextResponse.json(
    {
      success: false,
      changed: false,
      requestedTier,
      error:
        "Plans are activated only by Stripe after a completed payment. Nothing was changed on this account.",
      nextStep:
        "Finish checkout from the Billing page. Your plan updates automatically once Stripe confirms the payment.",
    },
    { status: 409 }
  );
}
