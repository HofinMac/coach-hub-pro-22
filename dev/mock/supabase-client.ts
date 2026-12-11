/**
 * Offline stand-in for src/integrations/supabase/client.ts with made-up data, for looking
 * at screens without signing in to the real project: `npm run dev:mock`.
 * Reads filter fixture rows; writes are accepted and ignored. Not part of the app build.
 * Pick the signed-in person with ?as=coach | client (remembered in localStorage).
 */
const COACH = "00000000-0000-4000-8000-000000000001";
const CLIENTS = [
  ["00000000-0000-4000-8000-000000000011", "Klára Nováková", "plate", "dumbbell"],
  ["00000000-0000-4000-8000-000000000012", "Tomáš Král", "crest", "kettlebell"],
  ["00000000-0000-4000-8000-000000000013", "Petra Svobodová", "plate", "dumbbell"],
  ["00000000-0000-4000-8000-000000000014", "Marek Dvořák", "crest", "bolt"],
  ["00000000-0000-4000-8000-000000000015", "Eva Horáková", "plate", "dumbbell"],
] as const;

const params = new URLSearchParams(location.search);
if (params.get("as")) localStorage.setItem("mock-as", params.get("as")!);
const as = localStorage.getItem("mock-as") === "client" ? "client" : "coach";
const USER_ID = as === "client" ? CLIENTS[0][0] : COACH;

const now = new Date();
const at = (dayOffset: number, h: number, m = 0) => {
  const d = new Date(now);
  d.setDate(d.getDate() + dayOffset);
  d.setHours(h, m, 0, 0);
  return d.toISOString();
};
const inMinutes = (min: number) => new Date(now.getTime() + min * 60_000).toISOString();
const created = at(-60, 9);

const profiles = [
  { id: COACH, full_name: "Jiří Hofhanzl", email: "trener@example.com", role: "coach", onboarding_done: true, assigned_coach_id: null,
    profile_photo_url: null, avatar_style: "plate", avatar_symbol: "dumbbell", cover_photo_url: null, bg_preset: "none", created_at: created, phone: null },
  ...CLIENTS.map(([id, full_name, avatar_style, avatar_symbol], i) => ({
    id, full_name, email: `klient${i + 1}@example.com`, role: "client", onboarding_done: true, assigned_coach_id: COACH,
    profile_photo_url: null, avatar_style, avatar_symbol, cover_photo_url: null, bg_preset: "none", created_at: created, phone: null,
  })),
];

const slot = (id: string, start: string, minutes: number, extra: Record<string, unknown> = {}) => ({
  id, coach_id: COACH, start_time: start, end_time: new Date(new Date(start).getTime() + minutes * 60_000).toISOString(),
  slot_type: "individual", status: "booked", capacity: 1, booked_count: 1, manual_client_name: null, location: "Gym Holešovice",
  notes: null, price: 800, created_at: created, ...extra,
});
const coach_slots = [
  slot("s1", inMinutes(18), 60),
  slot("s2", inMinutes(150), 90, { slot_type: "group", capacity: 8, booked_count: 5 }),
  slot("s3", inMinutes(300), 60, { status: "available", booked_count: 0 }),
  slot("s4", inMinutes(360), 60, { manual_client_name: "Petra (mimo aplikaci)" }),
  slot("s5", at(1, 8), 60),
  slot("s6", at(1, 17), 60),
  slot("s7", at(2, 7, 30), 60),
  slot("s8", at(-1, 9), 60, { status: "completed" }),
];
const slot_bookings = [
  { id: "b1", slot_id: "s1", client_id: CLIENTS[0][0], status: "confirmed", created_at: created },
  ...[1, 2, 3, 4].map(i => ({ id: `b2${i}`, slot_id: "s2", client_id: CLIENTS[i][0], status: "confirmed", created_at: created })),
  { id: "b5", slot_id: "s5", client_id: CLIENTS[1][0], status: "confirmed", created_at: created },
  { id: "b6", slot_id: "s6", client_id: CLIENTS[2][0], status: "pending", created_at: created },
  { id: "b7", slot_id: "s7", client_id: CLIENTS[3][0], status: "confirmed", created_at: created },
];
const ex = (exerciseId: string, exerciseName: string, sets: number, reps: string, rest: number, supersetId?: string) =>
  ({ exerciseId, exerciseName, sets, reps, rpe: 8, rest, supersetId });
const workout_plans = [
  { id: "p1", coach_id: COACH, client_id: CLIENTS[0][0], title: "Nohy & core", status: "active", description: "Trénink A",
    exercises: [ex("squat", "Dřep s velkou činkou", 4, "6", 120), ex("rdl", "Rumunský mrtvý tah", 4, "10", 90, "ss1"), ex("plank", "Plank", 4, "45s", 0, "ss1"), ex("lunge", "Výpady s jednoručkami", 3, "12", 60)],
    created_at: created, updated_at: at(-2, 10) },
  { id: "p2", coach_id: COACH, client_id: CLIENTS[1][0], title: "Horní polovina", status: "active", description: null,
    exercises: [ex("bench", "Bench press", 4, "8", 120), ex("row", "Přítahy v předklonu", 4, "10", 90)], created_at: created, updated_at: at(-5, 10) },
  { id: "p3", coach_id: COACH, client_id: CLIENTS[2][0], title: "Kondice 30 min", status: "active", description: null,
    exercises: [ex("burpee", "Angličáky", 5, "12", 45)], created_at: created, updated_at: at(-9, 10) },
];
const coach_client_records = CLIENTS.map(([client_id], i) => ({
  id: `r${i}`, coach_id: COACH, client_id, status: i === 4 ? "at_risk" : "active", tags: [], notes: null, created_at: created, updated_at: created,
}));
const messages = [
  { id: "m1", coach_id: COACH, client_id: CLIENTS[0][0], sender_id: CLIENTS[0][0], body: "Dobrý den, můžu dnes přijít o 10 minut dřív?", read_at: null, created_at: inMinutes(-35) },
  { id: "m2", coach_id: COACH, client_id: CLIENTS[0][0], sender_id: COACH, body: "Jasně, budu tam.", read_at: null, created_at: inMinutes(-30) },
  { id: "m3", coach_id: COACH, client_id: CLIENTS[1][0], sender_id: CLIENTS[1][0], body: "Díky za včerejšek 💪", read_at: inMinutes(-600), created_at: inMinutes(-700) },
];

const offline_clients = [
  { id: "o1", coach_id: COACH, full_name: "Jana Bez Aplikace", email: "jana@example.com", phone: null, channel: "email", note: "", archived: false, created_at: created },
  { id: "o2", coach_id: COACH, full_name: "Pavel Telefon", email: null, phone: "+420 777 123 456", channel: "whatsapp", note: "", archived: false, created_at: created, telegram_chat_id: null, telegram_link_token: "tg-o2" },
  { id: "o4", coach_id: COACH, full_name: "Tereza Telegram", email: null, phone: null, channel: "telegram", note: "", archived: false, created_at: created, telegram_chat_id: null, telegram_link_token: "tg-o4" },
  { id: "o3", coach_id: COACH, full_name: "Lenka Nemocná", email: "lenka@example.com", phone: "777 222 333", channel: "email", note: "", archived: false, created_at: created },
];
coach_slots.push(
  slot("s9", inMinutes(420), 60, { manual_client_name: "Jana Bez Aplikace", offline_client_id: "o1" }),
  slot("s10", inMinutes(480), 60, { manual_client_name: "Pavel Telefon", offline_client_id: "o2" }),
  slot("s11", inMinutes(540), 60, { manual_client_name: "Lenka Nemocná", offline_client_id: "o3" }),
);
const conf = (id: string, slot_id: string, offline_client_id: string, status: string, client_message = "") => ({
  id, slot_id, coach_id: COACH, offline_client_id, token: `tok-${id}`, status, client_message,
  responded_at: status === "pending" ? null : inMinutes(-60), sent_at: inMinutes(-120), send_error: null, reminder_sent_at: null,
});
const slot_confirmations = [conf("c1", "s9", "o1", "confirmed"), conf("c2", "s10", "o2", "pending"), conf("c3", "s11", "o3", "declined", "Omlouvám se, jsem nemocná.")];

const TABLES: Record<string, Record<string, unknown>[]> = {
  offline_clients, slot_confirmations,
  profiles, coach_slots, slot_bookings, workout_plans, coach_client_records, messages,
  client_packages: [{ id: "k1", coach_id: COACH, client_id: CLIENTS[0][0], name: "10 tréninků", total_credits: 10, used_credits: 4, price: 7000, status: "active", valid_until: null, created_at: created, updated_at: created }],
  payments: [{ id: "pay1", coach_id: COACH, client_id: CLIENTS[0][0], package_id: "k1", amount: 7000, status: "paid", paid_at: at(-20, 12), due_date: null, note: null, created_at: created }],
  workout_logs: [{ id: "l1", plan_id: "p1", client_id: CLIENTS[0][0], completed_at: at(-3, 18), duration_minutes: 55, notes: null, rating: 4, created_at: at(-3, 18) }],
  user_settings: [], push_subscriptions: [], slot_invitations: [], client_invites: [], client_intake: [], progress_entries: [],
  coach_gyms: [], gyms: [], gym_reviews: [], coach_exercises: [], client_challenges: [], reward_history: [], promo_campaigns: [],
  coach_certificates: [], coach_benefits: [], notification_events: [],
};

type Row = Record<string, unknown>;
type Result = { data: unknown; error: null; count: number };

class Query implements PromiseLike<Result> {
  private rows: Row[];
  private mode: "many" | "single" | "maybe" = "many";
  private write = false;
  constructor(table: string) { this.rows = structuredClone(TABLES[table] ?? []); }
  private filter(fn: (r: Row) => boolean) { if (!this.write) this.rows = this.rows.filter(fn); return this; }
  select() { return this; }
  eq(c: string, v: unknown) { return this.filter(r => r[c] === v); }
  neq(c: string, v: unknown) { return this.filter(r => r[c] !== v); }
  in(c: string, vs: unknown[]) { return this.filter(r => vs.includes(r[c])); }
  is(c: string, v: unknown) { return this.filter(r => (r[c] ?? null) === v); }
  gte(c: string, v: string) { return this.filter(r => String(r[c]) >= v); }
  gt(c: string, v: string) { return this.filter(r => String(r[c]) > v); }
  lte(c: string, v: string) { return this.filter(r => String(r[c]) <= v); }
  lt(c: string, v: string) { return this.filter(r => String(r[c]) < v); }
  order(c: string, opts?: { ascending?: boolean }) {
    const dir = opts?.ascending === false ? -1 : 1;
    this.rows.sort((a, b) => (String(a[c]) > String(b[c]) ? dir : -dir));
    return this;
  }
  limit(n: number) { this.rows = this.rows.slice(0, n); return this; }
  range(a: number, b: number) { this.rows = this.rows.slice(a, b + 1); return this; }
  or() { return this; } not() { return this; } ilike() { return this; } like() { return this; }
  contains() { return this; } match() { return this; } filterBy() { return this; } textSearch() { return this; }
  insert(v: Row | Row[]) { this.write = true; this.rows = Array.isArray(v) ? v : [v]; return this; }
  upsert(v: Row | Row[]) { return this.insert(v); }
  update(v: Row) { this.write = true; this.rows = [v]; return this; }
  delete() { this.write = true; this.rows = []; return this; }
  single() { this.mode = "single"; return this; }
  maybeSingle() { this.mode = "maybe"; return this; }
  then<A = Result, B = never>(ok?: ((v: Result) => A | PromiseLike<A>) | null, fail?: ((e: unknown) => B | PromiseLike<B>) | null) {
    const data = this.mode === "many" ? this.rows : this.rows[0] ?? null;
    return Promise.resolve({ data, error: null, count: this.rows.length }).then(ok, fail);
  }
}

const user = { id: USER_ID, email: profiles.find(p => p.id === USER_ID)!.email, user_metadata: {}, app_metadata: {} };
const session = { user, access_token: "mock", refresh_token: "mock", expires_at: Date.now() / 1000 + 3600 };

const RPC: Record<string, unknown> = {
  get_user_role: as,
  get_client_last_activity: CLIENTS.map(([client_id], i) => ({ client_id, last_activity: i === 4 ? at(-30, 9) : at(-1, 9) })),
  get_my_slot_invitations: [],
  request_slot_confirmation: slot_confirmations[1],
  get_slot_confirmation: {
    status: "pending", client_name: "Jana Bez Aplikace", client_message: "", coach_name: "Jiří Hofhanzl",
    coach_phone: "+420 777 000 111", coach_email: "trener@example.com", start_time: inMinutes(420),
    end_time: inMinutes(480), slot_type: "individual", notes: "", closed: false, telegram_linked: false, telegram_link_token: "tg-o1",
  },
};

const channel = { on: () => channel, subscribe: () => channel, unsubscribe: () => Promise.resolve("ok") };

export const supabase = {
  from: (table: string) => new Query(table),
  rpc: (fn: string) => Promise.resolve({ data: RPC[fn] ?? null, error: null }),
  auth: {
    getUser: () => Promise.resolve({ data: { user }, error: null }),
    getSession: () => Promise.resolve({ data: { session }, error: null }),
    onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
    signOut: () => Promise.resolve({ error: null }),
    signInWithPassword: () => Promise.resolve({ data: { user, session }, error: null }),
    signUp: () => Promise.resolve({ data: { user, session }, error: null }),
    signInWithOAuth: () => Promise.resolve({ data: null, error: null }),
    updateUser: () => Promise.resolve({ data: { user }, error: null }),
    resetPasswordForEmail: () => Promise.resolve({ data: null, error: null }),
  },
  channel: () => channel,
  removeChannel: () => Promise.resolve("ok"),
  storage: {
    from: () => ({
      upload: () => Promise.resolve({ data: null, error: null }),
      getPublicUrl: () => ({ data: { publicUrl: "" } }),
      createSignedUrl: () => Promise.resolve({ data: { signedUrl: "" }, error: null }),
      remove: () => Promise.resolve({ data: null, error: null }),
    }),
  },
  functions: { invoke: () => Promise.resolve({ data: null, error: null }) },
};
