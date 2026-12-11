/**
 * Personal data tools (GDPR): export, account deletion, health data consent and
 * content reports (DSA). See migration 20261209090000_account_privacy.
 */
import { supabase } from "@/integrations/supabase/client";
import { from, rpc } from "@/lib/db";

// Everything the signed-in user can read about themselves (and, for coaches, their
// clients). RLS decides what comes back.
const EXPORT_TABLES = [
  "profiles", "user_settings", "client_intake", "coach_client_records", "workout_plans", "workout_logs",
  "progress_entries", "messages", "slot_bookings", "coach_slots", "client_packages", "payments",
  "slot_invitations", "offline_clients", "slot_confirmations", "coach_exercises", "coach_gyms",
  "gym_reviews", "content_reports",
] as const;

export async function exportMyData() {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("Nejste přihlášen/a");
  const result: Record<string, unknown> = {
    exported_at: new Date().toISOString(),
    account: { id: user.id, email: user.email, created_at: user.created_at },
  };
  for (const table of EXPORT_TABLES) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data, error } = await (supabase as any).from(table).select("*").limit(10000);
    result[table] = error ? { error: error.message } : data;
  }
  const blob = new Blob([JSON.stringify(result, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `coach-hub-data-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function deleteMyAccount() {
  const { data, error } = await supabase.functions.invoke("delete-account", { body: { confirm: "SMAZAT" } });
  if (error) throw error;
  if (!(data as { deleted?: boolean } | null)?.deleted) throw new Error("Účet se nepodařilo smazat");
  await supabase.auth.signOut().catch(() => {});
}

export async function setHealthConsent(consent: boolean) {
  const { data, error } = await rpc("set_health_consent", { _consent: consent });
  if (error) throw error;
  return data as string | null;
}

export async function fetchHealthConsent(userId: string) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data } = await (supabase as any).from("profiles").select("health_consent_at").eq("id", userId).maybeSingle();
  return (data?.health_consent_at as string | null) ?? null;
}

export async function reportContent(reportedUserId: string | null, reason: string, context: "messages" | "profile" | "other" = "messages") {
  const { error } = await from("content_reports").insert({ reported_user_id: reportedUserId, reason: reason.trim(), context });
  if (error) throw error;
}
