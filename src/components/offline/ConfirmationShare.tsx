import { Copy, MessageCircle, Smartphone } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useCurrentProfile } from "@/hooks/use-current-profile";
import {
  confirmationLink, confirmationMessage, markShared, reminderMessage, smsUrl, whatsappUrl,
  type OfflineClient,
} from "@/lib/offline-clients";

/**
 * Buttons that open the coach's own WhatsApp / SMS with a prepared message and the
 * confirmation link (free, the coach just presses Send).
 */
export function ConfirmationShare({ client, slotId, token, start, kind = "confirm", compact = false }: {
  client: Pick<OfflineClient, "full_name" | "phone" | "channel">;
  slotId: string;
  token: string;
  start: Date;
  kind?: "confirm" | "reminder";
  compact?: boolean;
}) {
  const { profile } = useCurrentProfile();
  const coachName = profile?.full_name ?? "";
  const text = kind === "confirm" ? confirmationMessage(coachName, start, token) : reminderMessage(coachName, start, token);
  const shared = () => { if (kind === "confirm") markShared(slotId).catch(() => {}); };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success("Zpráva zkopírována");
      shared();
    } catch {
      toast.error(confirmationLink(token));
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
