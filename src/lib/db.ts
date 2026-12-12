// In-memory storage - no native modules, works everywhere including Vercel
interface User {
  id: string;
  email: string;
  name: string;
  is_admin: number;
  password_hash?: string;
  created_at?: string;
}
interface Subscription {
  id: string;
  user_id: string;
  tier: string;
  status: string;
  stripe_customer_id?: string;
  stripe_subscription_id?: string;
  current_period_end?: string;
  updated_at?: string;
}
// A paid plan that arrived before the buyer had an account.
// Applied when they sign up / log in with the same email.
interface PendingGrant {
  email: string;
  tier: string;
  status: string;
  stripe_customer_id?: string;
  stripe_subscription_id?: string;
  current_period_end?: string;
  created_at: string;
}
interface TaskUsage {
  user_id: string;
  period_start: string; // ISO date of the first of the month, UTC
  count: number;
}
interface AdminCode {
  code: string;
  tier: string;
  max_uses: number;
  uses: number;
  description?: string;
  is_gift?: number;
  is_admin?: number;
}
interface Session {
  token: string;
  userId: string;
  createdAt: number;
}
interface StorefrontProduct {
  id: string;
  user_id: string;
  name: string;
  price: number;
  category: string;
  description?: string;
  image_url?: string;
  variant?: string;
  created_at?: string;
  updated_at?: string;
}

const store = {
  users: [] as User[],
  subscriptions: [] as Subscription[],
  sessions: [] as Session[],
  pendingGrants: [] as PendingGrant[],
  taskUsage: [] as TaskUsage[],
  storefront_products: [] as StorefrontProduct[],
  adminCodes: [
    { code: 'AUREA2026', tier: 'unlimited', max_uses: 9999, uses: 0, description: 'Owner registration code - grants admin access', is_gift: 0, is_admin: 1 },
    { code: 'FAMILY4EVR', tier: 'pro', max_uses: 9999, uses: 0, description: 'Family/team access code - grants pro access', is_gift: 0, is_admin: 0 }
  ] as AdminCode[],
  ownerCodes: [] as any[],
};

let initialized = false;
function init() {
  if (initialized) return;
  initialized = true;
  const id = 'ceo_' + Math.random().toString(36).substring(2, 11);
  store.users.push({ id, email: 'owner@axelai.app', name: 'Aurea', is_admin: 1, created_at: new Date().toISOString() });
  store.subscriptions.push({ id: 'sub_' + id, user_id: id, tier: 'unlimited', status: 'active' });
}

export function generateSessionToken(): string {
  return 'sess_' + Date.now().toString(36) + '_' + Math.random().toString(36).substring(2, 15);
}

export function createSession(userId: string): Session {
  const token = generateSessionToken();
  const session: Session = { token, userId, createdAt: Date.now() };
  store.sessions.push(session);
  // Clean old sessions (keep max 100)
  if (store.sessions.length > 100) {
    store.sessions = store.sessions.slice(-100);
  }
  return session;
}

export function getSession(token: string): Session | undefined {
  return store.sessions.find(s => s.token === token);
}

export function getDb() {
  init();
  return {
    prepare(sql: string) {
      return {
        get: (...params: any[]) => {
          if (sql.includes('admin_codes')) {
            return store.adminCodes.find(c => c.code === params[0] && (c.uses < c.max_uses || c.max_uses === -1)) || null;
          }
          if (sql.includes('storefront_products WHERE id') && sql.includes('user_id')) {
            return store.storefront_products.find(p => p.id === params[0] && p.user_id === params[1]) || null;
          }
          if (sql.includes('storefront_products WHERE id')) {
            // Just filter by id
            const id = params[0];
            if (params[1] !== undefined) {
              return store.storefront_products.find(p => p.id === params[0] && p.user_id === params[1]) || null;
            }
            return store.storefront_products.find(p => p.id === params[0]) || null;
          }
          if (sql.includes('users WHERE email')) return store.users.find(u => u.email === params[0]) || null;
          if (sql.includes('users WHERE id')) return store.users.find(u => u.id === params[0]) || null;
          if (sql.includes('users WHERE is_admin')) return store.users.find(u => u.is_admin === 1) || null;
          if (sql.includes('subscriptions WHERE user_id')) return store.subscriptions.find(s => s.user_id === params[0]) || null;
          if (sql.includes('owner_codes WHERE code')) return store.ownerCodes.find(c => c.code === params[0]) || null;
          return null;
        },
        all: (...params: any[]) => {
          if (sql.includes('admin_codes')) return store.adminCodes;
          if (sql.includes('owner_codes')) return store.ownerCodes;
          if (sql.includes('storefront_products')) {
            // Filter by user_id if provided
            const userId = params[0];
            if (sql.includes('WHERE user_id')) {
              return store.storefront_products.filter(p => p.user_id === userId);
            }
            return store.storefront_products;
          }
          if (sql.includes('users')) return store.users;
          if (sql.includes('subscriptions')) return store.subscriptions;
          return [];
        },
        run: (...params: any[]) => {
          if (sql.includes('INSERT INTO storefront_products')) {
            const now = new Date().toISOString();
            store.storefront_products.push({
              id: params[0], user_id: params[1], name: params[2],
              price: params[3], category: params[4],
              description: params[5] || '', image_url: params[6] || '',
              variant: params[7] || 'standard',
              created_at: now, updated_at: now
            });
          } else if (sql.includes('UPDATE storefront_products SET')) {
            const idx = store.storefront_products.findIndex(p => p.id === params[7] && p.user_id === params[8]);
            if (idx >= 0) {
              const p = store.storefront_products[idx];
              if (params[0] !== undefined) p.name = params[0];
              if (params[1] !== undefined) p.price = params[1];
              if (params[2] !== undefined) p.category = params[2];
              if (params[3] !== undefined) p.description = params[3];
              if (params[4] !== undefined) p.image_url = params[4];
              if (params[5] !== undefined) p.variant = params[5];
              p.updated_at = new Date().toISOString();
            }
          } else if (sql.includes('DELETE FROM storefront_products')) {
            const idx = store.storefront_products.findIndex(p => p.id === params[0] && p.user_id === params[1]);
            if (idx >= 0) store.storefront_products.splice(idx, 1);
          } else if (sql.includes('INSERT INTO users') && sql.includes('password_hash')) {
            store.users.push({ id: params[0], email: params[1], name: params[2], password_hash: params[3], is_admin: params[4] || 0, created_at: new Date().toISOString() });
          } else if (sql.includes('INSERT INTO users')) {
            store.users.push({ id: params[0], email: params[1], name: params[2], is_admin: params[3] || 0, created_at: new Date().toISOString() });
          } else if (sql.includes('INSERT INTO subscriptions')) {
            store.subscriptions.push({ id: params[0], user_id: params[1], tier: params[2], status: params[3] });
          } else if (sql.includes('UPDATE subscriptions SET tier')) {
            const sub = store.subscriptions.find(s => s.user_id === params[1]);
            if (sub) sub.tier = params[0];
          } else if (sql.includes('UPDATE users SET is_admin')) {
            const user = store.users.find(u => u.id === params[0]);
            if (user) user.is_admin = 1;
          } else if (sql.includes('UPDATE admin_codes SET uses')) {
            const code = store.adminCodes.find(c => c.code === params[0]);
            if (code) code.uses++;
          } else if (sql.includes('CREATE TABLE')) {
            // Silently ignore - in-memory
          } else if (sql.includes('INSERT OR IGNORE INTO owner_codes') || sql.includes('INSERT INTO owner_codes')) {
            const existing = store.ownerCodes.find((c: any) => c.code === params[1]);
            if (!existing) {
              store.ownerCodes.push({ id: params[0], code: params[1], description: params[2], is_gift: params[3] || 0, max_uses: params[4] || 1, used: 0, created_at: new Date().toISOString() });
            }
          }
          return {};
        },
      };
    },
  };
}

/* ------------------------------------------------------------------ *
 * Subscription / usage helpers
 *
 * These work on the store directly (no SQL string matching) so the
 * Stripe webhook can write a real plan to a real user record.
 * ------------------------------------------------------------------ */

function currentPeriodStart(): string {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();
}

export function findUserByEmail(email: string): User | undefined {
  init();
  const needle = (email || '').trim().toLowerCase();
  if (!needle) return undefined;
  return store.users.find(u => (u.email || '').toLowerCase() === needle);
}

export function findUserById(userId: string): User | undefined {
  init();
  return store.users.find(u => u.id === userId);
}

export function getSubscriptionForUser(userId: string): Subscription | undefined {
  init();
  return store.subscriptions.find(s => s.user_id === userId);
}

export function findSubscriptionByStripeCustomerId(customerId: string): Subscription | undefined {
  init();
  if (!customerId) return undefined;
  return store.subscriptions.find(s => s.stripe_customer_id === customerId);
}

export function findSubscriptionByStripeSubscriptionId(subscriptionId: string): Subscription | undefined {
  init();
  if (!subscriptionId) return undefined;
  return store.subscriptions.find(s => s.stripe_subscription_id === subscriptionId);
}

export interface GrantPlanInput {
  tier: string;
  status: string;
  email?: string | null;
  userId?: string | null;
  stripeCustomerId?: string | null;
  stripeSubscriptionId?: string | null;
  currentPeriodEnd?: string | null;
}

export interface GrantPlanResult {
  applied: boolean;
  pending?: boolean;
  userId?: string;
  email?: string;
  reason?: string;
}

/**
 * Grant (or update) a plan for the real customer behind a Stripe event.
 * Matches by user id, then Stripe customer/subscription id, then email.
 * If the buyer has no account yet, the grant is parked against their email
 * and applied the moment they sign up or log in with it.
 */
export function grantPlan(input: GrantPlanInput): GrantPlanResult {
  init();

  const user =
    (input.userId ? findUserById(input.userId) : undefined) ||
    (input.stripeCustomerId ? (() => {
      const sub = findSubscriptionByStripeCustomerId(input.stripeCustomerId!);
      return sub ? findUserById(sub.user_id) : undefined;
    })() : undefined) ||
    (input.stripeSubscriptionId ? (() => {
      const sub = findSubscriptionByStripeSubscriptionId(input.stripeSubscriptionId!);
      return sub ? findUserById(sub.user_id) : undefined;
    })() : undefined) ||
    (input.email ? findUserByEmail(input.email) : undefined);

  if (!user) {
    if (!input.email) {
      return { applied: false, reason: 'No account matches this payment and the event carried no customer email.' };
    }
    const email = input.email.trim().toLowerCase();
    store.pendingGrants = store.pendingGrants.filter(g => g.email !== email);
    store.pendingGrants.push({
      email,
      tier: input.tier,
      status: input.status,
      stripe_customer_id: input.stripeCustomerId || undefined,
      stripe_subscription_id: input.stripeSubscriptionId || undefined,
      current_period_end: input.currentPeriodEnd || undefined,
      created_at: new Date().toISOString(),
    });
    return { applied: false, pending: true, email, reason: 'No account yet — plan held for this email until sign-up.' };
  }

  applyToUser(user, input);
  return { applied: true, userId: user.id, email: user.email };
}

function applyToUser(user: User, input: GrantPlanInput): Subscription {
  const now = new Date().toISOString();
  let sub = getSubscriptionForUser(user.id);
  if (!sub && input.stripeSubscriptionId) {
    sub = findSubscriptionByStripeSubscriptionId(input.stripeSubscriptionId);
    if (sub) sub.user_id = user.id;
  }
  if (!sub && input.stripeCustomerId) {
    sub = findSubscriptionByStripeCustomerId(input.stripeCustomerId);
    if (sub) sub.user_id = user.id;
  }

  if (!sub) {
    sub = {
      id: 'sub_' + Math.random().toString(36).substring(2, 11),
      user_id: user.id,
      tier: input.tier,
      status: input.status,
    };
    store.subscriptions.push(sub);
  }

  sub.tier = input.tier;
  sub.status = input.status;
  if (input.stripeCustomerId) sub.stripe_customer_id = input.stripeCustomerId;
  if (input.stripeSubscriptionId) sub.stripe_subscription_id = input.stripeSubscriptionId;
  if (input.currentPeriodEnd) sub.current_period_end = input.currentPeriodEnd;
  sub.updated_at = now;
  return sub;
}

/**
 * Apply any plan that was paid for before this account existed.
 * Called on sign-up and login.
 */
export function claimPendingGrants(user: User): Subscription | undefined {
  init();
  const email = (user.email || '').trim().toLowerCase();
  if (!email) return undefined;
  const pending = store.pendingGrants.find(g => g.email === email);
  if (!pending) return undefined;

  const sub = applyToUser(user, {
    tier: pending.tier,
    status: pending.status,
    stripeCustomerId: pending.stripe_customer_id,
    stripeSubscriptionId: pending.stripe_subscription_id,
    currentPeriodEnd: pending.current_period_end,
  });
  store.pendingGrants = store.pendingGrants.filter(g => g.email !== email);
  return sub;
}

/** Tasks used by this user in the current calendar month (UTC). */
export function getTaskUsageCount(userId: string): number {
  init();
  const period = currentPeriodStart();
  const row = store.taskUsage.find(u => u.user_id === userId);
  if (!row) return 0;
  if (row.period_start !== period) {
    row.period_start = period;
    row.count = 0;
  }
  return row.count;
}

/** Count one task against this user's monthly allowance. */
export function incrementTaskUsage(userId: string): number {
  init();
  const period = currentPeriodStart();
  let row = store.taskUsage.find(u => u.user_id === userId);
  if (!row) {
    row = { user_id: userId, period_start: period, count: 0 };
    store.taskUsage.push(row);
  }
  if (row.period_start !== period) {
    row.period_start = period;
    row.count = 0;
  }
  row.count += 1;
  return row.count;
}
