// @vitest-environment node
import { beforeAll, describe, expect, it } from "vitest";
import { CLIENT, COACH, createTestDb } from "./helpers";

let asUser: Awaited<ReturnType<typeof createTestDb>>["asUser"];

beforeAll(async () => {
  ({ asUser } = await createTestDb());
}, 60_000);

describe("profile avatar", () => {
  it("defaults to the weight plate", async () => {
    const { rows } = await asUser<{ avatar_style: string; avatar_symbol: string }>(
      COACH, `SELECT avatar_style, avatar_symbol FROM public.profiles WHERE id = '${COACH}'`);
    expect(rows[0]).toEqual({ avatar_style: "plate", avatar_symbol: "dumbbell" });
  });

  it("lets users pick their own crest and symbol", async () => {
    await asUser(CLIENT, `UPDATE public.profiles SET avatar_style = 'crest', avatar_symbol = 'kettlebell' WHERE id = '${CLIENT}'`);
    const { rows } = await asUser<{ avatar_style: string }>(CLIENT, `SELECT avatar_style FROM public.profiles WHERE id = '${CLIENT}'`);
    expect(rows[0].avatar_style).toBe("crest");
  });

  it("rejects unknown styles and symbols", async () => {
    await expect(asUser(CLIENT, `UPDATE public.profiles SET avatar_style = 'cartoon' WHERE id = '${CLIENT}'`)).rejects.toThrow();
    await expect(asUser(CLIENT, `UPDATE public.profiles SET avatar_symbol = 'skull' WHERE id = '${CLIENT}'`)).rejects.toThrow();
  });

  it("does not let a client change the coach's avatar", async () => {
    await asUser(CLIENT, `UPDATE public.profiles SET avatar_style = 'crest' WHERE id = '${COACH}'`);
    const { rows } = await asUser<{ avatar_style: string }>(COACH, `SELECT avatar_style FROM public.profiles WHERE id = '${COACH}'`);
    expect(rows[0].avatar_style).toBe("plate");
  });
});
