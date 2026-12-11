import { Copy, MessageCircle, Smartphone } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useCurrentProfile } from "@/hooks/use-current-profile";
import {
  confirmationLink, confirmationMessage, markReminderShared, markShared, reminderMessage, smsUrl, whatsappUrl,
  type OfflineClient,
} from "@/lib/offline-clients";

/**
 * Buttons that open the coach's own WhatsApp / SMS with a prepared message and the
 * confirmation link (free, the coach just presses Send).
 */
export function ConfirmationShare({ client, slotId, token, start, kind = "confirm", compact = false, text: customText, onShared }: {
  client: Pick<OfflineClient, "full_name" | "phone" | "channel">;
  slotId?: string;
  token?: string;
  start?: Date;
  kind?: "confirm" | "reminder";
  compact?: boolean;
  /** Own message instead of the confirmation/reminder text (e.g. a Telegram invitation). */
  text?: string;
  onShared?: () => void;
}) {
  const { profile } = useCurrentProfile();
  const coachName = profile?.full_name ?? "";
  const text = customText
    ?? (kind === "confirm" ? confirmationMessage(coachName, start!, token!) : reminderMessage(coachName, start!, token!));
  const shared = () => {
    if (slotId && !customText) (kind === "confirm" ? markShared(slotId) : markReminderShared(slotId)).catch(() => {});
    onShared?.();
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success("Zpráva zkopírována");
      shared();
    } catch {
      toast.error(token ? confirmationLink(token) : "Zprávu se nepodařilo zkopírovat");
    }
  };

  const primary = client.channel === "sms" ? "sms" : "whatsapp";
  const wa = (
    <Button key="wa" size="sm" variant={primary === "whatsapp" ? "default" : "outline"} className="gap-1.5" asChild>
      <a href={whatsappUrl(client.phone, text)} target="_blank" rel="noreferrer" onClick={shared}>
        <MessageCircle className="h-3.5 w-3.5" /> WhatsApp
      </a>
    </Button>
  );
  const sms = (
    <Button key="sms" size="sm" variant={primary === "sms" ? "default" : "outline"} className="gap-1.5" asChild>
      <a href={smsUrl(client.phone, text)} onClick={shared}>
        <Smartphone className="h-3.5 w-3.5" /> SMS
      </a>
    </Button>
  );

  return (
    <div className="flex flex-wrap gap-1.5">
      {primary === "sms" ? [sms, wa] : [wa, sms]}
      <Button size="sm" variant="ghost" className="gap-1.5" onClick={copy}>
        <Copy className="h-3.5 w-3.5" /> {compact ? "Kopírovat" : "Kopírovat zprávu"}
      </Button>
    </div>
  );
}
