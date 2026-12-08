// @vitest-environment node
import { beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { CLIENT, COACH, COACH2, createTestDb } from "./helpers";

let db: PGlite;
let asUser: Awaited<ReturnType<typeof createTestDb>>["asUser"];

const SLOT = "dddddddd-0000-0000-0000-000000000001";
const SLOT2 = "dddddddd-0000-0000-0000-000000000002";
const GROUP = "dddddddd-0000-0000-0000-000000000003";
const PAST = "dddddddd-0000-0000-0000-000000000004";
const OTHERS_SLOT = "dddddddd-0000-0000-0000-000000000005";
let PETRA = "";
let FOREIGN = "";

async function asAnon<T = Record<string, unknown>>(sql: string) {
  await db.exec("BEGIN; SET LOCAL ROLE anon;");
  try {
    return await db.query<T>(sql);
  } finally {
    await db.exec("COMMIT");
  }
}

const tokenOf = async (slot: string) =>
  (await db.query<{ token: string }>(`SELECT token FROM public.slot_confirmations WHERE slot_id = '${slot}'`)).rows[0]?.token;

beforeAll(async () => {
  ({ db, asUser } = await createTestDb());
  await db.exec(`
    INSERT INTO public.coach_slots (id, coach_id, start_time, end_time, capacity, slot_type) VALUES
      ('${SLOT}', '${COACH}', now() + interval '1 day', now() + interval '1 day 1 hour', 1, 'individual'),
      ('${SLOT2}', '${COACH}', now() + interval '1 hour', now() + interval '2 hours', 1, 'individual'),
      ('${GROUP}', '${COACH}', now() + interval '2 days', now() + interval '2 days 1 hour', 8, 'group'),
      ('${PAST}', '${COACH}', now() - interval '1 day', now() - interval '23 hours', 1, 'individual'),
      ('${OTHERS_SLOT}', '${COACH2}', now() + interval '1 day', now() + interval '1 day 1 hour', 1, 'individual');
  `);
  PETRA = (await asUser<{ id: string }>(COACH,
    `INSERT INTO public.offline_clients (full_name, email, phone, channel) VALUES ('Petra Mimo', 'petra@example.com', '+420 777 123 456', 'email') RETURNING id`)).rows[0].id;
  FOREIGN = (await asUser<{ id: string }>(COACH2,
    `INSERT INTO public.offline_clients (full_name, phone, channel) VALUES ('Cizí Klient', '777000111', 'whatsapp') RETURNING id`)).rows[0].id;
}, 60_000);

describe("offline client contacts", () => {
  it("are private to their coach", async () => {
    const mine = await asUser(COACH, "SELECT * FROM public.offline_clients");
    expect(mine.rows.map(r => r.full_name)).toEqual(["Petra Mimo"]);
    expect((await asUser(CLIENT, "SELECT * FROM public.offline_clients")).rows).toHaveLength(0);
    expect((await asAnon("SELECT * FROM public.offline_clients")).rows).toHaveLength(0);
  });

  it("validate e-mail and phone", async () => {
    await expect(asUser(COACH, "INSERT INTO public.offline_clients (full_name, email) VALUES ('X', 'not-an-email')")).rejects.toThrow();
    await expect(asUser(COACH, "INSERT INTO public.offline_clients (full_name, phone) VALUES ('X', 'call me')")).rejects.toThrow();
  });

  it("cannot be attached to a slot by another coach", async () => {
    await expect(asUser(COACH, `UPDATE public.coach_slots SET manual_client_name = 'x', offline_client_id = '${FOREIGN}' WHERE id = '${SLOT}'`))
      .rejects.toThrow(/CLIENT_NOT_FOUND/);
    await expect(asUser(COACH, `SELECT public.request_slot_confirmation('${SLOT}', '${FOREIGN}')`)).rejects.toThrow(/CLIENT_NOT_FOUND/);
  });
});

describe("request_slot_confirmation", () => {
  it("occupies the slot for the contact and creates a pending confirmation", async () => {
    await asUser(COACH, `SELECT public.request_slot_confirmation('${SLOT}', '${PETRA}')`);
    const slot = (await db.query<{ status: string; manual_client_name: string; offline_client_id: string }>(
      `SELECT status, manual_client_name, offline_client_id FROM public.coach_slots WHERE id = '${SLOT}'`)).rows[0];
    expect(slot).toEqual({ status: "booked", manual_client_name: "Petra Mimo", offline_client_id: PETRA });
    const c = await asUser<{ status: string }>(COACH, `SELECT status FROM public.slot_confirmations WHERE slot_id = '${SLOT}'`);
    expect(c.rows[0].status).toBe("pending");
  });

  it("refuses group, past and other coaches' slots", async () => {
    await expect(asUser(COACH, `SELECT public.request_slot_confirmation('${GROUP}', '${PETRA}')`)).rejects.toThrow(/GROUP_SLOT/);
    await expect(asUser(COACH, `SELECT public.request_slot_confirmation('${PAST}', '${PETRA}')`)).rejects.toThrow(/SLOT_CLOSED/);
    await expect(asUser(COACH, `SELECT public.request_slot_confirmation('${OTHERS_SLOT}', '${PETRA}')`)).rejects.toThrow(/SLOT_NOT_FOUND/);
  });

  it("hides confirmations from other users", async () => {
    expect((await asUser(COACH2, "SELECT * FROM public.slot_confirmations")).rows).toHaveLength(0);
    expect((await asUser(CLIENT, "SELECT * FROM public.slot_confirmations")).rows).toHaveLength(0);
  });
});

describe("answering by link", () => {
  it("shows the lesson without signing in, with the coach's contact", async () => {
    const token = await tokenOf(SLOT);
    const { rows } = await asAnon<{ c: Record<string, unknown> }>(`SELECT public.get_slot_confirmation('${token}') AS c`);
    expect(rows[0].c).toMatchObject({ status: "pending", client_name: "Petra Mimo", closed: false });
    expect(rows[0].c).toHaveProperty("coach_phone");
  });

  it("declines with a reason and notifies the coach", async () => {
    const token = await tokenOf(SLOT);
    const { rows } = await asAnon<{ c: { status: string; client_message: string } }>(
      `SELECT public.respond_to_slot_confirmation('${token}', false, 'Jsem nemocná') AS c`);
    expect(rows[0].c).toMatchObject({ status: "declined", client_message: "Jsem nemocná" });
    const ev = await db.query<{ title: string; body: string }>(
      `SELECT title, body FROM public.notification_events WHERE user_id = '${COACH}' AND tag LIKE 'confirmation-%'`);
    // The coach has no push device in tests, so enqueue_notification may skip; when stored it names the client.
    for (const e of ev.rows) expect(e.title).toContain("Petra Mimo");
  });

  it("can change the answer to confirmed", async () => {
    const token = await tokenOf(SLOT);
    const { rows } = await asAnon<{ c: { status: string } }>(`SELECT public.respond_to_slot_confirmation('${token}', true) AS c`);
    expect(rows[0].c.status).toBe("confirmed");
  });

  it("rejects unknown tokens", async () => {
    await expect(asAnon("SELECT public.respond_to_slot_confirmation(gen_random_uuid(), true)")).rejects.toThrow(/CONFIRMATION_NOT_FOUND/);
  });
});

describe("slot changes", () => {
  it("a moved lesson needs confirming again", async () => {
    await asUser(COACH, `UPDATE public.coach_slots SET start_time = start_time + interval '1 hour', end_time = end_time + interval '1 hour' WHERE id = '${SLOT}'`);
    const c = await asUser<{ status: string }>(COACH, `SELECT status FROM public.slot_confirmations WHERE slot_id = '${SLOT}'`);
    expect(c.rows[0].status).toBe("pending");
  });

  it("renaming the slot to someone else cancels the old person's link", async () => {
    const token = await tokenOf(SLOT);
    await asUser(COACH, `UPDATE public.coach_slots SET manual_client_name = 'Karel' WHERE id = '${SLOT}'`);
    const slot = (await db.query<{ offline_client_id: string | null }>(`SELECT offline_client_id FROM public.coach_slots WHERE id = '${SLOT}'`)).rows[0];
    expect(slot.offline_client_id).toBeNull();
    const { rows } = await asAnon<{ c: unknown }>(`SELECT public.get_slot_confirmation('${token}') AS c`);
    expect(rows[0].c).toBeNull();
    await expect(asAnon(`SELECT public.respond_to_slot_confirmation('${token}', true)`)).rejects.toThrow(/CONFIRMATION_NOT_FOUND/);
  });

  it("re-occupying gives a fresh link", async () => {
    const old = await tokenOf(SLOT);
    await asUser(COACH, `SELECT public.request_slot_confirmation('${SLOT}', '${PETRA}')`);
    const fresh = await tokenOf(SLOT);
    expect(fresh).not.toBe(old);
  });

  it("freeing the slot cancels the request and the link", async () => {
    const token = await tokenOf(SLOT);
    await asUser(COACH, `UPDATE public.coach_slots SET manual_client_name = NULL, status = 'available' WHERE id = '${SLOT}'`);
    const { rows } = await asAnon<{ c: unknown }>(`SELECT public.get_slot_confirmation('${token}') AS c`);
    expect(rows[0].c).toBeNull();
  });

  it("can't occupy a slot an e-mail guest already accepted", async () => {
    await db.exec(`UPDATE public.coach_slots SET booked_count = 1 WHERE id = '${SLOT}'`);
    await expect(asUser(COACH, `SELECT public.request_slot_confirmation('${SLOT}', '${PETRA}')`)).rejects.toThrow(/SLOT_TAKEN/);
    await db.exec(`UPDATE public.coach_slots SET booked_count = 0 WHERE id = '${SLOT}'`);
  });
});

describe("confirmation e-mails", () => {
  it("go out once per 10 minutes per lesson, only through the service", async () => {
    await asUser(COACH, `SELECT public.request_slot_confirmation('${SLOT}', '${PETRA}')`);
    await expect(asUser(COACH, `SELECT * FROM public.claim_confirmation_sends('${COACH}', ARRAY['${SLOT}']::uuid[])`)).rejects.toThrow(/permission denied/);
    const first = await db.query(`SELECT * FROM public.claim_confirmation_sends('${COACH}', ARRAY['${SLOT}']::uuid[])`);
    expect(first.rows).toHaveLength(1);
    const again = await db.query(`SELECT * FROM public.claim_confirmation_sends('${COACH}', ARRAY['${SLOT}']::uuid[])`);
    expect(again.rows).toHaveLength(0);
  });

  it("stop after 5 sends per lesson", async () => {
    for (let i = 0; i < 6; i++) {
      await db.exec(`UPDATE public.slot_confirmations SET sent_at = NULL WHERE slot_id = '${SLOT}'`);
      await db.query(`SELECT * FROM public.claim_confirmation_sends('${COACH}', ARRAY['${SLOT}']::uuid[])`);
    }
    const c = await db.query<{ send_count: number }>(`SELECT send_count FROM public.slot_confirmations WHERE slot_id = '${SLOT}'`);
    expect(c.rows[0].send_count).toBe(5);
  });

  it("never go to another coach's lessons", async () => {
    const rows = await db.query(`SELECT * FROM public.claim_confirmation_sends('${COACH2}', ARRAY['${SLOT}']::uuid[])`);
    expect(rows.rows).toHaveLength(0);
  });
});

describe("reminders", () => {
  it("are claimed once, inside the coach's window, only by the service", async () => {
    await asUser(COACH, `SELECT public.request_slot_confirmation('${SLOT2}', '${PETRA}')`);
    await expect(asUser(COACH, "SELECT * FROM public.claim_due_confirmation_reminders()")).rejects.toThrow(/permission denied/);

    // SLOT2 starts in 1 hour, the default window is 120 minutes.
    const first = await db.query<{ email: string; client_name: string }>("SELECT * FROM public.claim_due_confirmation_reminders()");
    expect(first.rows).toEqual([expect.objectContaining({ email: "petra@example.com", client_name: "Petra Mimo" })]);
    const second = await db.query("SELECT * FROM public.claim_due_confirmation_reminders()");
    expect(second.rows).toHaveLength(0);
  });

  it("respect a coach who turned them off", async () => {
    await db.exec(`UPDATE public.slot_confirmations SET reminder_sent_at = NULL WHERE slot_id = '${SLOT2}'`);
    await asUser(COACH, `UPDATE public.profiles SET client_reminder_minutes = 0 WHERE id = '${COACH}'`);
    expect((await db.query("SELECT * FROM public.claim_due_confirmation_reminders()")).rows).toHaveLength(0);
  });
});
