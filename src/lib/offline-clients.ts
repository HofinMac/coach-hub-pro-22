/**
 * Clients without the app: contacts, confirmation links and messages the coach can
 * send from their own phone (WhatsApp / SMS). See migration 20261208090000_offline_clients.
 */
import { format } from "date-fns";
import { cs } from "date-fns/locale";
import { supabase } from "@/integrations/supabase/client";
import { from, rpc } from "@/lib/db";
import { publicAppUrl } from "@/lib/app-url";

export type OfflineChannel = "email" | "whatsapp" | "sms" | "telegram";

export interface OfflineClient {
  id: string;
  coach_id: string;
  full_name: string;
  email: string | null;
  phone: string | null;
  channel: OfflineChannel;
  note: string;
  archived: boolean;
  created_at: string;
  telegram_chat_id: number | null;
  telegram_link_token: string;
  telegram_linked_at: string | null;
}

export type ConfirmationStatus = "pending" | "confirmed" | "declined";

export interface SlotConfirmation {
  id: string;
  slot_id: string;
  offline_client_id: string | null;
  token: string;
  status: ConfirmationStatus;
  client_message: string;
  responded_at: string | null;
  sent_at: string | null;
  send_error: string | null;
  reminder_sent_at: string | null;
}

export const CHANNEL_LABELS: Record<OfflineChannel, string> = { email: "E-mail", whatsapp: "WhatsApp", sms: "SMS", telegram: "Telegram" };

/** Username of our Telegram bot (without @); Telegram features stay hidden until it is set. */
export const TELEGRAM_BOT = (import.meta.env.VITE_TELEGRAM_BOT as string | undefined)?.replace(/^@/, "") ?? "";
export const telegramEnabled = TELEGRAM_BOT !== "";
export const telegramLink = (linkToken: string) => `https://t.me/${TELEGRAM_BOT}?start=${linkToken}`;

/** Confirmations and reminders go out on their own (e-mail, or Telegram once connected). */
export const sendsAutomatically = (c: Pick<OfflineClient, "channel" | "email" | "telegram_chat_id">) =>
  (c.channel === "telegram" && !!c.telegram_chat_id) || (c.channel === "email" && !!c.email);

export function telegramInviteMessage(coachName: string, linkToken: string) {
  return `Dobrý den, potvrzení a připomínky tréninků vám můžu posílat přes Telegram. Stačí jednou kliknout a dát Start: ${telegramLink(linkToken)}\n${coachName}`;
}

export const CONFIRMATION_LABELS: Record<ConfirmationStatus, string> = {
  pending: "Čeká na potvrzení",
  confirmed: "Potvrzeno",
  declined: "Nemůže přijít",
};

export async function fetchOfflineClients(): Promise<OfflineClient[]> {
  const { data, error } = await from("offline_clients").select("*").eq("archived", false).order("full_name");
  if (error) throw error;
  return (data ?? []) as OfflineClient[];
}

export async function saveOfflineClient(input: Pick<OfflineClient, "full_name" | "email" | "phone" | "channel" | "note"> & { id?: string }) {
  const row = {
    full_name: input.full_name.trim(),
    email: input.email?.trim() || null,
    phone: input.phone?.trim() || null,
    channel: input.channel,
    note: input.note.trim(),
  };
  const query = input.id ? from("offline_clients").update(row).eq("id", input.id) : from("offline_clients").insert(row);
  const { data, error } = await query.select("*").single();
  if (error) throw error;
  return data as OfflineClient;
}

export async function archiveOfflineClient(id: string) {
  const { error } = await from("offline_clients").update({ archived: true }).eq("id", id);
  if (error) throw error;
}

export async function fetchConfirmations(slotIds: string[]): Promise<Map<string, SlotConfirmation>> {
  if (slotIds.length === 0) return new Map();
  const { data, error } = await from("slot_confirmations").select("*").in("slot_id", slotIds);
  if (error) throw error;
  return new Map(((data ?? []) as SlotConfirmation[]).map(c => [c.slot_id, c]));
}

/** Occupies the slot for the contact and creates (or resets) the confirmation. */
export async function requestConfirmation(slotId: string, offlineClientId: string): Promise<SlotConfirmation> {
  const { data, error } = await rpc("request_slot_confirmation", { _slot_id: slotId, _offline_client_id: offlineClientId });
  if (error) throw error;
  return data as SlotConfirmation;
}

/** Sends the confirmation(s) by e-mail or Telegram; returns how many lessons went out. */
export async function emailConfirmations(slotIds: string[]) {
  const { data, error } = await supabase.functions.invoke("send-slot-confirmations", { body: { slotIds } });
  if (error) throw error;
  return (data ?? { sent: 0, failed: 0 }) as { sent: number; failed: number };
}

export async function markShared(slotId: string) {
  await rpc("mark_slot_confirmation_shared", { _slot_id: slotId });
}

export async function markReminderShared(slotId: string) {
  await rpc("mark_slot_reminder_shared", { _slot_id: slotId });
}

export const confirmationLink = (token: string) => `${publicAppUrl()}/potvrzeni/${token}`;

/** Digits for wa.me / sms: links; Czech numbers without a prefix get +420. */
export function phoneDigits(phone: string | null | undefined) {
  const digits = (phone ?? "").replace(/[^\d]/g, "");
  if (!digits) return null;
  return digits.length === 9 ? `420${digits}` : digits;
}

const whenText = (start: Date) => `${format(start, "EEEE d. M.", { locale: cs })} v ${format(start, "H:mm")}`;

export function confirmationMessage(coachName: string, start: Date, token: string) {
  return `Dobrý den, máme spolu trénink ${whenText(start)}. Potvrďte mi ho prosím tady: ${confirmationLink(token)}\n${coachName}`;
}

export function reminderMessage(coachName: string, start: Date, token: string) {
  return `Dobrý den, připomínám trénink ${whenText(start)}. Kdybyste nemohl(a), dejte mi prosím vědět: ${confirmationLink(token)}\n${coachName}`;
}

export const whatsappUrl = (phone: string | null | undefined, text: string) => {
  const digits = phoneDigits(phone);
  return `https://wa.me/${digits ?? ""}?text=${encodeURIComponent(text)}`;
};

// iOS and Android both understand "sms:<number>?&body=" well enough.
export const smsUrl = (phone: string | null | undefined, text: string) =>
  `sms:${phone ? `+${phoneDigits(phone)}` : ""}?&body=${encodeURIComponent(text)}`;
