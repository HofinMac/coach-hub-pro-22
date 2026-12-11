import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { CHANNEL_LABELS, saveOfflineClient, telegramEnabled, type OfflineChannel, type OfflineClient } from "@/lib/offline-clients";

const CHANNELS: OfflineChannel[] = telegramEnabled ? ["email", "telegram", "whatsapp", "sms"] : ["email", "whatsapp", "sms"];

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const PHONE_RE = /^\+?[0-9 ]{6,20}$/;

/** Add or edit a client who doesn't use the app. Mount with a fresh `key` per opening. */
export function OfflineClientDialog({ open, onOpenChange, client, onSaved }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  client?: OfflineClient | null;
  onSaved: (client: OfflineClient) => void;
}) {
  const [name, setName] = useState(client?.full_name ?? "");
  const [email, setEmail] = useState(client?.email ?? "");
  const [phone, setPhone] = useState(client?.phone ?? "");
  const [channel, setChannel] = useState<OfflineChannel>(client?.channel ?? "email");
  const [note, setNote] = useState(client?.note ?? "");
  const [saving, setSaving] = useState(false);

  const save = async () => {
    if (!name.trim()) return toast.error("Vyplňte jméno.");
    if (email.trim() && !EMAIL_RE.test(email.trim())) return toast.error("E-mail nevypadá správně.");
    if (phone.trim() && !PHONE_RE.test(phone.trim())) return toast.error("Telefon zadejte jen číslicemi, např. +420 777 123 456.");
    if (channel === "email" && !email.trim()) return toast.error("Pro zasílání e-mailem vyplňte e-mail.");
    if ((channel === "whatsapp" || channel === "sms") && !phone.trim()) return toast.error("Pro WhatsApp nebo SMS vyplňte telefon.");
    setSaving(true);
    try {
      const saved = await saveOfflineClient({ id: client?.id, full_name: name, email, phone, channel, note });
      toast.success(client ? "Klient upraven" : "Klient přidán");
      onSaved(saved);
      onOpenChange(false);
    } catch (err) {
      console.error(err);
      toast.error("Klienta se nepodařilo uložit.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{client ? "Upravit klienta" : "Klient bez aplikace"}</DialogTitle>
          <DialogDescription>
            Klient aplikaci instalovat nemusí. Termíny mu potvrdíme e-mailem, nebo mu je pošlete přes WhatsApp či SMS ze svého telefonu.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3 py-1">
          <div className="space-y-1.5">
            <Label htmlFor="oc-name">Jméno</Label>
            <Input id="oc-name" value={name} onChange={e => setName(e.target.value)} placeholder="Jana Nováková" maxLength={120} />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="oc-email">E-mail</Label>
              <Input id="oc-email" type="email" inputMode="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="jana@email.cz" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="oc-phone">Telefon</Label>
              <Input id="oc-phone" type="tel" inputMode="tel" value={phone} onChange={e => setPhone(e.target.value)} placeholder="+420 777 123 456" />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label>Jak mu posílat potvrzení a připomínky</Label>
            <div className={`grid gap-1.5 ${CHANNELS.length === 4 ? "grid-cols-2 sm:grid-cols-4" : "grid-cols-3"}`} role="radiogroup">
              {CHANNELS.map(c => (
                <button
                  key={c}
                  type="button"
                  role="radio"
                  aria-checked={channel === c}
                  onClick={() => setChannel(c)}
                  className={cn(
                    "rounded-md border px-2 py-2 text-sm font-semibold transition-colors",
                    channel === c ? "border-primary bg-primary/10 text-primary" : "border-border bg-card text-muted-foreground hover:bg-accent",
                  )}
                >
                  {CHANNEL_LABELS[c]}
                </button>
              ))}
            </div>
            <p className="text-xs text-muted-foreground">
              {channel === "email"
                ? "Potvrzení i připomínka před tréninkem přijdou automaticky e-mailem."
                : channel === "telegram"
                  ? "Klient si jednou připojí Telegram odkazem od vás. Pak mu potvrzení i připomínky chodí automaticky a zdarma. Do té doby použijeme e-mail, pokud ho vyplníte."
                  : "Zprávu s odkazem připravíme a otevřeme ve vašem telefonu, vy ji jen odešlete. Připomínku pošlete stejně jedním klepnutím."}
            </p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="oc-note">Poznámka</Label>
            <Textarea id="oc-note" value={note} onChange={e => setNote(e.target.value)} rows={2} maxLength={500} placeholder="Jen pro vás" />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Zrušit</Button>
          <Button onClick={save} disabled={saving}>{saving ? "Ukládám…" : "Uložit"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
