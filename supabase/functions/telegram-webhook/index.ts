// Telegram bot webhook: a client without the app opens t.me/<bot>?start=<token>
// (token = offline_clients.telegram_link_token) and their chat gets connected, so
// confirmations and reminders arrive in Telegram. /stop disconnects.
// verify_jwt is off; Telegram authenticates with the secret token set in setWebhook.
import { createClient } from "npm:@supabase/supabase-js@2";
import { sendTelegram } from "../_shared/telegram.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const WEBHOOK_SECRET = Deno.env.get("TELEGRAM_WEBHOOK_SECRET") ?? "";
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const ok = () => new Response("ok");

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return new Response("POST only", { status: 405 });
  if (!WEBHOOK_SECRET || req.headers.get("X-Telegram-Bot-Api-Secret-Token") !== WEBHOOK_SECRET) {
    return new Response("Unauthorized", { status: 401 });
  }

  try {
    const update = await req.json();
    const message = update?.message;
    const chatId: number | undefined = message?.chat?.id;
    const text: string = (message?.text ?? "").trim();
    // Only private chats; ignore groups and anything else.
    if (!chatId || message?.chat?.type !== "private") return ok();

    const admin = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

    if (text.startsWith("/start")) {
      const token = text.split(/\s+/)[1] ?? "";
      if (!UUID_RE.test(token)) {
        await sendTelegram(chatId, "Dobrý den! Pro připojení použijte prosím odkaz, který vám poslal trenér.");
        return ok();
      }
      const { data, error } = await admin.rpc("link_offline_client_telegram", { _token: token, _chat_id: chatId });
      if (error) throw error;
      if (!data) {
        await sendTelegram(chatId, "Tento odkaz už neplatí. Požádejte prosím trenéra o nový.");
        return ok();
      }
      await sendTelegram(chatId,
        `Hotovo, ${data.client_name}. Potvrzení a připomínky tréninků od trenéra ${data.coach_name} vám teď budou chodit sem.\n\nOdhlásit se můžete příkazem /stop.`);
      return ok();
    }

    if (text === "/stop") {
      const { error } = await admin.rpc("unlink_telegram_chat", { _chat_id: chatId });
      if (error) throw error;
      await sendTelegram(chatId, "Odhlášeno. Zprávy o trénincích sem už chodit nebudou.");
      return ok();
    }

    await sendTelegram(chatId, "Tento chat slouží jen pro potvrzení a připomínky tréninků. S trenérem se prosím domluvte přímo.");
    return ok();
  } catch (err) {
    console.error("telegram-webhook error:", err);
    // 200 so Telegram doesn't retry the same update forever.
    return ok();
  }
});
