// @vitest-environment node
import { beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { ADMIN, CLIENT, COACH, COACH2, createTestDb } from "./helpers";

let db: PGlite;
let asUser: Awaited<ReturnType<typeof createTestDb>>["asUser"];

const SLOT = "eeeeeeee-0000-0000-0000-000000000001";

beforeAll(async () => {
  ({ db, asUser } = await createTestDb());
}, 60_000);

const intake = async () =>
  (await db.query<{ injuries: string[]; injury_detail: string }>(
    `SELECT injuries, injury_detail FROM public.client_intake WHERE client_id = '${CLIENT}'`)).rows[0];

describe("health data consent", () => {
  it("drops injuries saved without consent", async () => {
    await asUser(CLIENT, `INSERT INTO public.client_intake (client_id, injuries, injury_detail) VALUES ('${CLIENT}', ARRAY['Koleno'], 'po operaci')`);
    expect(await intake()).toEqual({ injuries: [], injury_detail: "" });
  });

  it("keeps them once the client consents", async () => {
    await asUser(CLIENT, "SELECT public.set_health_consent(true)");
    await asUser(CLIENT, `UPDATE public.client_intake SET injuries = ARRAY['Koleno'], injury_detail = 'po operaci' WHERE client_id = '${CLIENT}'`);
    expect(await intake()).toEqual({ injuries: ["Koleno"], injury_detail: "po operaci" });
  });

  it("erases them when the consent is withdrawn", async () => {
    await asUser(CLIENT, "SELECT public.set_health_consent(false)");
    expect(await intake()).toEqual({ injuries: [], injury_detail: "" });
    const p = await db.query<{ health_consent_at: string | null }>(`SELECT health_consent_at FROM public.profiles WHERE id = '${CLIENT}'`);
    expect(p.rows[0].health_consent_at).toBeNull();
  });
});

describe("content reports", () => {
  it("anyone signed in can report, but only as themselves", async () => {
    await asUser(CLIENT, `INSERT INTO public.content_reports (reported_user_id, reason) VALUES ('${COACH}', 'Nevhodné zprávy')`);
    await expect(asUser(CLIENT, `INSERT INTO public.content_reports (reporter_id, reported_user_id, reason) VALUES ('${COACH2}', '${COACH}', 'podvrh')`))
      .rejects.toThrow();
  });

  it("reports are visible to the reporter and admins only", async () => {
    expect((await asUser(CLIENT, "SELECT * FROM public.content_reports")).rows).toHaveLength(1);
    expect((await asUser(COACH, "SELECT * FROM public.content_reports")).rows).toHaveLength(0);
    expect((await asUser(ADMIN, "SELECT * FROM public.content_reports")).rows).toHaveLength(1);
  });

  it("only admins resolve them", async () => {
    await asUser(CLIENT, "UPDATE public.content_reports SET status = 'resolved'");
    expect((await db.query<{ status: string }>("SELECT status FROM public.content_reports")).rows[0].status).toBe("open");
    await asUser(ADMIN, "UPDATE public.content_reports SET status = 'resolved', resolution = 'Vyřešeno', resolved_at = now()");
    expect((await db.query<{ status: string }>("SELECT status FROM public.content_reports")).rows[0].status).toBe("resolved");
  });

  it("can't be filed pre-resolved", async () => {
    await expect(asUser(CLIENT, `INSERT INTO public.content_reports (reason, status) VALUES ('test test', 'resolved')`)).rejects.toThrow();
  });
});

describe("account deletion", () => {
  it("is prepared only by the service and frees the seat", async () => {
    await db.exec(`
      INSERT INTO public.coach_slots (id, coach_id, start_time, end_time, capacity, booked_count, status)
        VALUES ('${SLOT}', '${COACH}', now() + interval '1 day', now() + interval '1 day 1 hour', 1, 1, 'booked');
      INSERT INTO public.slot_bookings (slot_id, client_id, status) VALUES ('${SLOT}', '${CLIENT}', 'confirmed');
    `);
    await expect(asUser(CLIENT, `SELECT public.prepare_account_deletion('${CLIENT}')`)).rejects.toThrow(/permission denied/);
    await db.exec(`SELECT public.prepare_account_deletion('${CLIENT}')`);
    const s = await db.query<{ booked_count: number; status: string }>(`SELECT booked_count, status FROM public.coach_slots WHERE id = '${SLOT}'`);
    expect(s.rows[0]).toEqual({ booked_count: 0, status: "available" });
  });

  it("deleting the user removes their data and keeps the coach's slot", async () => {
    await db.exec(`DELETE FROM auth.users WHERE id = '${CLIENT}'`);
    expect((await db.query(`SELECT 1 FROM public.profiles WHERE id = '${CLIENT}'`)).rows).toHaveLength(0);
    expect((await db.query(`SELECT 1 FROM public.client_intake WHERE client_id = '${CLIENT}'`)).rows).toHaveLength(0);
    expect((await db.query(`SELECT 1 FROM public.slot_bookings WHERE client_id = '${CLIENT}'`)).rows).toHaveLength(0);
    expect((await db.query(`SELECT 1 FROM public.coach_slots WHERE id = '${SLOT}'`)).rows).toHaveLength(1);
  });
});
