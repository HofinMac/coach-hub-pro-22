// Telegram Bot API (official, free). TELEGRAM_BOT_TOKEN is a function secret;
// without it Telegram delivery is simply off.
const TOKEN = Deno.env.get("TELEGRAM_BOT_TOKEN") ?? "";

export const telegramEnabled = () => TOKEN !== "";

export interface TelegramButton {
  text: string;
  url: string;
}

/** Sends a plain-text message, optionally with link buttons. Returns an error text or null. */
export async function sendTelegram(chatId: number | string, text: string, buttons: TelegramButton[][] = []) {
  if (!TOKEN) return "telegram disabled";
  const resp = await fetch(`https://api.telegram.org/bot${TOKEN}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      chat_id: chatId,
      text,
      disable_web_page_preview: true,
      ...(buttons.length ? { reply_markup: { inline_keyboard: buttons } } : {}),
    }),
  });
  if (resp.ok) return null;
  const err = (await resp.text()).slice(0, 300);
  console.error("Telegram error", resp.status, err);
  return `${resp.status}: ${err}`;
}
