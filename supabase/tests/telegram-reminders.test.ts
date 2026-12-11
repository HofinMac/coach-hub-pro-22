// @vitest-environment node
import { beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { COACH, COACH2, createTestDb } from "./helpers";

let db: PGlite;
let asUser: Awaited<ReturnType<typeof createTestDb>>["asUser"];

const SLOT = "ffffffff-0000-0000-0000-000000000001";
let TOM = "";

beforeAll(async () => {
  ({ db, asUser } = await createTestDb());
  await db.exec(`
    INSERT INTO public.coach_slots (id, coach_id, start_time, end_time, capacity, slot_type)
      VALUES ('${SLOT}', '${COACH}', now() + interval '1 hour', now() + interval '2 hours', 1, 'individual');
  `);
  TOM = (await asUser<{ id: string }>(COACH,
    "INSERT INTO public.offline_clients (full_name, channel) VALUES ('Tom Telegram', 'telegram') RETURNING id")).rows[0].id;
  await asUser(COACH, `SELECT public.request_slot_confirmation('${SLOT}', '${TOM}')`);
}, 60_000);

const linkToken = async () =>
  (await db.query<{ t: string }>(`SELECT telegram_link_token AS t FROM public.offline_clients WHERE id = '${TOM}'`)).rows[0].t;

describe("telegram linking", () => {
  it("the confirmation page offers the link while not connected", async () => {
    const token = (await db.query<{ token: string }>(`SELECT token FROM public.slot_confirmations WHERE slot_id = '${SLOT}'`)).rows[0].token;
    const { rows } = await db.query<{ c: { telegram_linked: boolean; telegram_link_token: string } }>(`SELECT public.get_slot_confirmation('${token}') AS c`);
    expect(rows[0].c.telegram_linked).toBe(false);
    expect(rows[0].c.telegram_link_token).toBe(await linkToken());
  });

  it("only the service links a chat, and the link works once", async () => {
    const t = await linkToken();
    await expect(asUser(COACH, `SELECT public.link_offline_client_telegram('${t}', 12345)`)).rejects.toThrow(/permission denied/);
    const first = await db.query<{ r: { client_name: string } | null }>(`SELECT public.link_offline_client_telegram('${t}', 12345) AS r`);
    expect(first.rows[0].r?.client_name).toBe("Tom Telegram");
    const again = await db.query<{ r: unknown }>(`SELECT public.link_offline_client_telegram('${t}', 999) AS r`);
    expect(again.rows[0].r).toBeNull();
    const c = await db.query<{ telegram_chat_id: string }>(`SELECT telegram_chat_id FROM public.offline_clients WHERE id = '${TOM}'`);
    expect(Number(c.rows[0].telegram_chat_id)).toBe(12345);
  });

  it("a connected client without e-mail gets confirmations and reminders via Telegram", async () => {
    const sends = await db.query<{ email: string | null; telegram_chat_id: string }>(
      `SELECT * FROM public.claim_confirmation_sends('${COACH}', ARRAY['${SLOT}']::uuid[])`);
    expect(sends.rows).toHaveLength(1);
    expect(sends.rows[0].email).toBeNull();
    expect(Number(sends.rows[0].telegram_chat_id)).toBe(12345);
    const reminders = await db.query<{ telegram_chat_id: string }>("SELECT * FROM public.claim_due_confirmation_reminders()");
    expect(reminders.rows.map(r => Number(r.telegram_chat_id))).toEqual([12345]);
  });

  it("/stop disconnects the chat", async () => {
    const n = await db.query<{ n: number }>("SELECT public.unlink_telegram_chat(12345) AS n");
    expect(n.rows[0].n).toBe(1);
  });
});

describe("manual reminders", () => {
  it("coaches mark only their own lessons", async () => {
    await db.exec(`UPDATE public.slot_confirmations SET reminder_sent_at = NULL WHERE slot_id = '${SLOT}'`);
    await asUser(COACH2, `SELECT public.mark_slot_reminder_shared('${SLOT}')`);
    let r = await db.query<{ reminder_sent_at: string | null }>(`SELECT reminder_sent_at FROM public.slot_confirmations WHERE slot_id = '${SLOT}'`);
    expect(r.rows[0].reminder_sent_at).toBeNull();
    await asUser(COACH, `SELECT public.mark_slot_reminder_shared('${SLOT}')`);
    r = await db.query<{ reminder_sent_at: string | null }>(`SELECT reminder_sent_at FROM public.slot_confirmations WHERE slot_id = '${SLOT}'`);
    expect(r.rows[0].reminder_sent_at).not.toBeNull();
  });
});
