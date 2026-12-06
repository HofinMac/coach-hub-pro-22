// @vitest-environment node
import { beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { CLIENT, COACH, createTestDb } from "./helpers";

let db: PGlite;
let asUser: Awaited<ReturnType<typeof createTestDb>>["asUser"];

/** Runs `sql` as the anonymous (signed-out) role. */
async function asAnon(sql: string) {
  await db.exec("BEGIN; SET LOCAL ROLE anon;");
  try {
    return await db.query(sql);
  } finally {
    await db.exec("ROLLBACK");
  }
}

beforeAll(async () => {
  ({ db, asUser } = await createTestDb());
}, 60_000);

describe("function grants", () => {
  it.each([
    "SELECT public.get_user_role(gen_random_uuid())",
    "SELECT public.book_coach_slot(gen_random_uuid())",
    "SELECT public.cancel_client_booking(gen_random_uuid())",
    "SELECT public.is_my_client(gen_random_uuid())",
    "SELECT public.mark_conversation_read(gen_random_uuid(), gen_random_uuid())",
    "SELECT * FROM public.get_client_last_activity(gen_random_uuid())",
  ])("signed-out users cannot run %s", async sql => {
    await expect(asAnon(sql)).rejects.toThrow(/permission denied/);
  });

  it("keeps the e-mail invitation and invited sign-up working without sign-in", async () => {
    await expect(asAnon("SELECT * FROM public.get_slot_invitation(gen_random_uuid())")).resolves.toBeDefined();
    await expect(asAnon("SELECT public.get_invite_coach_name(gen_random_uuid())")).resolves.toBeDefined();
  });

  it("signed-in users keep the helpers", async () => {
    const { rows } = await asUser<{ role: string }>(COACH, `SELECT public.get_user_role('${COACH}') AS role`);
    expect(rows[0].role).toBe("coach");
  });

  it("nobody calls trigger functions directly, but the triggers still fire", async () => {
    await expect(asUser(CLIENT, "SELECT public.consume_package_credit()")).rejects.toThrow();
    await asUser(COACH, `UPDATE public.profiles SET full_name = 'Nové jméno' WHERE id = '${COACH}'`);
    const { rows } = await asUser<{ full_name: string }>(COACH, `SELECT full_name FROM public.profiles WHERE id = '${COACH}'`);
    expect(rows[0].full_name).toBe("Nové jméno");
  });
});
