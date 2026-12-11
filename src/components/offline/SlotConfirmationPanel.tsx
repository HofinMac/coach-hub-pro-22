import { useCallback, useEffect, useState } from "react";
import { format, parseISO } from "date-fns";
import { cs } from "date-fns/locale";
import { Bell, Mail, Phone, Send } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { from } from "@/lib/db";
import {
  CONFIRMATION_LABELS, emailConfirmations, fetchConfirmations, phoneDigits, requestConfirmation, sendsAutomatically,
  type OfflineClient, type SlotConfirmation,
} from "@/lib/offline-clients";
import { ConfirmationShare } from "./ConfirmationShare";

const statusClass: Record<string, string> = {
  pending: "bg-muted text-muted-foreground",
  confirmed: "bg-success/15 text-success",
  declined: "bg-destructive/15 text-destructive",
};

/** Slot detail: confirmation state of a client without the app, and ways to (re)send it. */
export function SlotConfirmationPanel({ slotId, offlineClientId, start, isPast, onChanged }: {
  slotId: string;
  offlineClientId: string;
  start: Date;
  isPast: boolean;
  onChanged?: () => void;
}) {
  const [client, setClient] = useState<OfflineClient | null>(null);
  const [confirmation, setConfirmation] = useState<SlotConfirmation | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const [{ data }, confirmations] = await Promise.all([
      from("offline_clients").select("*").eq("id", offlineClientId).maybeSingle(),
      fetchConfirmations([slotId]),
    ]);
    setClient((data as OfflineClient | null) ?? null);
    const c = confirmations.get(slotId);
    setConfirmation(c && c.status !== ("cancelled" as string) ? c : null);
  }, [slotId, offlineClientId]);

  useEffect(() => { load().catch(console.error); }, [load]);

  if (!client) return null;
  const canEmail = sendsAutomatically(client);
  const via = client.channel === "telegram" ? "přes Telegram" : `na ${client.email}`;
  const digits = phoneDigits(client.phone);

  const sendEmail = async () => {
    setBusy(true);
    try {
      if (!confirmation) await requestConfirmation(slotId, client.id);
      const r = await emailConfirmations([slotId]);
      if (r.sent > 0) toast.success(`Žádost o potvrzení odeslána ${via}`);
      else if (r.failed > 0) toast.error("Zprávu se nepodařilo odeslat.");
      else toast.info("Zpráva už odešla před chvílí. Znovu ji jde poslat za 10 minut.");
      await load();
      onChanged?.();
    } catch (err) {
      console.error(err);
      toast.error("Žádost se nepodařilo odeslat.");
    } finally {
      setBusy(false);
    }
  };

  const createForShare = async () => {
    setBusy(true);
    try {
      await requestConfirmation(slotId, client.id);
      await load();
      onChanged?.();
    } catch (err) {
      console.error(err);
      toast.error("Žádost se nepodařilo vytvořit.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mt-3 space-y-2.5 border-t border-border pt-3">
      <div className="flex items-center justify-between gap-2">
        <span className={cn("label-caps rounded-full px-2.5 py-1 text-[11px] dark:rounded-sm", confirmation ? statusClass[confirmation.status] : "bg-muted text-muted-foreground")}>
          {confirmation ? CONFIRMATION_LABELS[confirmation.status] : "Žádost neodeslána"}
        </span>
        {digits && (
          <Button size="sm" variant="ghost" className="h-7 gap-1" asChild>
            <a href={`tel:+${digits}`}><Phone className="h-3 w-3" /> Zavolat</a>
          </Button>
        )}
      </div>

      {confirmation?.client_message && (
        <p className="rounded-md bg-muted p-2 text-sm italic text-foreground">„{confirmation.client_message}“</p>
      )}
      {confirmation && (
        <p className="text-xs text-muted-foreground">
          {confirmation.responded_at
            ? `Odpověď ${format(parseISO(confirmation.responded_at), "d. M. H:mm", { locale: cs })}`
            : confirmation.sent_at
              ? `Odesláno ${format(parseISO(confirmation.sent_at), "d. M. H:mm", { locale: cs })}`
              : "Zatím neodesláno"}
          {confirmation.send_error && " · e-mail se nepodařilo doručit"}
        </p>
      )}

      {!isPast && (
        canEmail ? (
          <div className="flex flex-wrap gap-1.5">
            <Button size="sm" variant={confirmation ? "outline" : "default"} className="gap-1.5" disabled={busy} onClick={sendEmail}>
              {confirmation ? <Send className="h-3.5 w-3.5" /> : <Mail className="h-3.5 w-3.5" />}
              {confirmation ? (client.channel === "telegram" ? "Poslat znovu" : "Poslat e-mail znovu") : "Poslat žádost o potvrzení"}
            </Button>
            {confirmation && confirmation.status !== "declined" && (
              <p className="flex items-center gap-1 text-xs text-muted-foreground">
                <Bell className="h-3 w-3" /> Připomínka přijde klientovi {client.channel === "telegram" ? "do Telegramu" : "e-mailem"} automaticky.
              </p>
            )}
          </div>
        ) : confirmation ? (
          <div className="space-y-2">
            <p className="text-xs font-medium text-muted-foreground">Žádost o potvrzení</p>
            <ConfirmationShare client={client} slotId={slotId} token={confirmation.token} start={start} compact />
            <p className="text-xs font-medium text-muted-foreground">Připomínka v den tréninku</p>
            <ConfirmationShare client={client} slotId={slotId} token={confirmation.token} start={start} kind="reminder" compact />
          </div>
        ) : (
          <Button size="sm" className="gap-1.5" disabled={busy} onClick={createForShare}>
            <Send className="h-3.5 w-3.5" /> Připravit žádost o potvrzení
          </Button>
        )
      )}
    </div>
  );
}
