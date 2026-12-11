// E-mails for clients without the app (public.slot_confirmations):
// - coach mode (signed-in coach, body { slotIds }): "please confirm" e-mail with
//   Potvrdit / Nemůžu přijít links to /potvrzeni/<token>, one e-mail per client;
// - reminder mode (body { mode: "reminders" }, kicked by the cron tick, no auth
//   needed): sends the reminders claim_due_confirmation_reminders() hands out.
// verify_jwt is off (supabase/config.toml) so pg_net can call it; coach mode checks
// the JWT itself, reminder mode only drains due reminders.
import { createClient } from "npm:@supabase/supabase-js@2";
import { sendTelegram } from "../_shared/telegram.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY")!;
const FROM_EMAIL = "Coach Hub <invite@coach-hub.eu>";
const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const APP_URL = Deno.env.get("APP_URL") ?? "https://coach-hub-pro-22.vercel.app";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));

const TZ = { timeZone: "Europe/Prague" } as const;
const time = (d: Date) => d.toLocaleTimeString("cs-CZ", { ...TZ, hour: "numeric", minute: "2-digit" });
const dayKey = (d: Date) => d.toLocaleDateString("cs-CZ", TZ);

function formatWhen(startIso: string, endIso: string) {
  const start = new Date(startIso);
  const day = start.toLocaleDateString("cs-CZ", { ...TZ, weekday: "long", day: "numeric", month: "long" });
  return `${day}, ${time(start)}–${time(new Date(endIso))}`;
}

/** Digits for wa.me / tel: links; Czech numbers without a prefix get +420. */
function phoneDigits(phone: string | null) {
  const digits = (phone ?? "").replace(/[^\d]/g, "");
  if (!digits) return null;
  return digits.length === 9 ? `420${digits}` : digits;
}

const button = (href: string, label: string, bg: string) =>
  `<a href="${href}" style="display:inline-block;background:${bg};color:#ffffff;padding:12px 22px;border-radius:999px;text-decoration:none;font-weight:700;margin:4px 8px 4px 0">${label}</a>`;

function contactBlock(coachName: string, phone: string | null) {
  const digits = phoneDigits(phone);
  if (!digits) return "";
  return `<p style="font-size:14px;color:#6E7772;margin-top:20px">Potřebujete něco domluvit? ${escapeHtml(coachName)}:
    <a href="tel:+${digits}" style="color:#0D6E66;font-weight:600">zavolat</a> ·
    <a href="https://wa.me/${digits}" style="color:#0D6E66;font-weight:600">napsat na WhatsApp</a></p>`;
}

const layout = (inner: string) => `
  <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;max-width:480px;margin:0 auto;color:#13201D;line-height:1.5">
    ${inner}
    <p style="font-size:12px;color:#98A19C;margin-top:28px">Zprávu poslala aplikace Coach Hub jménem vašeho trenéra. Aplikaci instalovat nemusíte.</p>
  </div>`;

async function sendEmail(to: string, subject: string, html: string) {
  const resp = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: FROM_EMAIL, to: [to], subject, html }),
  });
  if (resp.ok) return null;
  const text = (await resp.text()).slice(0, 300);
  console.error("Resend error", resp.status, text);
  return `${resp.status}: ${text}`;
}

// deno-lint-ignore no-explicit-any
type Admin = any;

interface SendRow {
  id: string;
  token: string;
  email: string | null;
  /** Set when the client connected Telegram (and prefers it or has no e-mail). */
  telegram_chat_id: number | null;
  start_time: string;
  end_time: string;
}

async function sendConfirmations(admin: Admin, coachId: string, slotIds: string[]) {
  // The database decides what may go out (per-lesson and daily limits) and logs it.
  const { data: rows, error } = await admin.rpc("claim_confirmation_sends", { _coach_id: coachId, _slot_ids: slotIds.slice(0, 60) });
  if (error) throw error;

  const { data: coach } = await admin.from("profiles").select("full_name, phone").eq("id", coachId).single();
  const coachName = coach?.full_name?.trim() || "Váš trenér";

  let sent = 0, failed = 0;
  const markFailed = (ids: string[], err: string) =>
    admin.from("slot_confirmations").update({ send_error: err, sent_at: null }).in("id", ids);

  // Telegram: one message per lesson with its own buttons.
  for (const r of ((rows ?? []) as SendRow[]).filter(r => r.telegram_chat_id)) {
    const link = `${APP_URL}/potvrzeni/${r.token}`;
    const err = await sendTelegram(r.telegram_chat_id!,
      `${coachName} s vámi domluvil(a) trénink:\n${formatWhen(r.start_time, r.end_time)}\n\nPotvrďte ho prosím:`,
      [[{ text: "✅ Potvrdit", url: `${link}?odpoved=ano` }, { text: "❌ Nemůžu přijít", url: `${link}?odpoved=ne` }]]);
    if (err) { failed++; await markFailed([r.id], err); } else sent++;
  }

  // E-mail: one message per address, listing all its lessons.
  const byEmail = new Map<string, SendRow[]>();
  for (const r of ((rows ?? []) as SendRow[]).filter(r => !r.telegram_chat_id && r.email)) {
    byEmail.set(r.email!, [...(byEmail.get(r.email!) ?? []), r]);
  }

  for (const [email, items] of byEmail) {
    items.sort((a, b) => a.start_time.localeCompare(b.start_time));
    const lessons = items.map(r => {
      const link = `${APP_URL}/potvrzeni/${r.token}`;
      return `<div style="border:1px solid #E4DFD4;border-radius:16px;padding:14px 16px;margin:12px 0">
        <p style="margin:0 0 8px;font-size:16px"><strong>${escapeHtml(formatWhen(r.start_time, r.end_time))}</strong></p>
        ${button(`${link}?odpoved=ano`, "Potvrdit", "#0D6E66")}${button(`${link}?odpoved=ne`, "Nemůžu přijít", "#6E7772")}
      </div>`;
    }).join("");
    const subject = items.length === 1
      ? `Potvrďte prosím trénink – ${formatWhen(items[0].start_time, items[0].end_time)}`
      : `Potvrďte prosím termíny tréninků (${items.length})`;
    const html = layout(`
      <h1 style="font-size:20px;margin-bottom:8px">Potvrďte prosím ${items.length === 1 ? "termín" : "termíny"}</h1>
      <p><strong>${escapeHtml(coachName)}</strong> s vámi ${items.length === 1 ? "domluvil(a) trénink" : "domluvil(a) tréninky"}:</p>
      ${lessons}
      <p style="font-size:13px;color:#6E7772">Odpověď můžete do začátku tréninku změnit stejnými tlačítky.</p>
      ${contactBlock(coachName, coach?.phone ?? null)}`);
    const err = await sendEmail(email, subject, html);
    if (err) {
      failed += items.length;
      await markFailed(items.map(r => r.id), err);
    } else {
      sent += items.length;
    }
  }
  return { sent, failed, skipped: slotIds.length - sent - failed };
}

interface ReminderRow {
  token: string;
  email: string | null;
  telegram_chat_id: number | null;
  coach_name: string;
  coach_phone: string | null;
  start_time: string;
  end_time: string;
  status: string;
}

async function sendReminders(admin: Admin) {
  const { data, error } = await admin.rpc("claim_due_confirmation_reminders");
  if (error) throw error;
  let sent = 0, failed = 0;
  for (const r of (data ?? []) as ReminderRow[]) {
    const start = new Date(r.start_time);
    const today = dayKey(start) === dayKey(new Date());
    const day = today ? "dnes" : start.toLocaleDateString("cs-CZ", { ...TZ, weekday: "long", day: "numeric", month: "numeric" });
    const link = `${APP_URL}/potvrzeni/${r.token}`;
    if (r.telegram_chat_id) {
      const buttons = [
        ...(r.status === "pending" ? [{ text: "✅ Potvrdit", url: `${link}?odpoved=ano` }] : []),
        { text: "❌ Nemůžu přijít", url: `${link}?odpoved=ne` },
      ];
      const err = await sendTelegram(r.telegram_chat_id,
        `Připomínka: ${day} v ${time(start)} máte trénink s ${r.coach_name}.\n${formatWhen(r.start_time, r.end_time)}`, [buttons]);
      if (err) failed++; else sent++;
      continue;
    }
    if (!r.email) continue;
    const html = layout(`
      <h1 style="font-size:20px;margin-bottom:8px">Připomínka tréninku</h1>
      <p style="font-size:16px">${today ? "Dnes" : "Brzy"} máte trénink s <strong>${escapeHtml(r.coach_name)}</strong>:<br/>
        <strong>${escapeHtml(formatWhen(r.start_time, r.end_time))}</strong></p>
      ${r.status === "pending" ? button(`${link}?odpoved=ano`, "Potvrdit", "#0D6E66") : ""}
      ${button(`${link}?odpoved=ne`, "Nemůžu přijít", "#6E7772")}
      ${contactBlock(r.coach_name, r.coach_phone)}`);
    const err = await sendEmail(r.email, `Připomínka: ${day} v ${time(start)} trénink s ${r.coach_name}`, html);
    if (err) failed++; else sent++;
  }
  return { sent, failed };
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "POST only" }, 405);

  try {
    const body = await req.json().catch(() => ({}));
    const admin = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

    if (body?.mode === "reminders") return json(await sendReminders(admin));

    const authHeader = req.headers.get("Authorization");
    if (!authHeader) return json({ error: "Missing authorization" }, 401);
    const caller = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { global: { headers: { Authorization: authHeader } } });
    const { data: { user } } = await caller.auth.getUser();
    if (!user) return json({ error: "Invalid session" }, 401);

    const slotIds: string[] = Array.isArray(body?.slotIds) ? body.slotIds.filter((s: unknown) => typeof s === "string") : [];
    if (slotIds.length === 0) return json({ error: "slotIds is required" }, 400);
    return json(await sendConfirmations(admin, user.id, slotIds));
  } catch (err) {
    console.error("send-slot-confirmations error:", err);
    return json({ error: "Unexpected error" }, 500);
  }
});
