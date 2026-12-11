import { useEffect, useState } from "react";
import { Mail, MessageCircle, Pencil, Phone, Plus, Send, Smartphone, Trash2 } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useCurrentProfile } from "@/hooks/use-current-profile";
import { ConfirmationShare } from "./ConfirmationShare";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { UserAvatar } from "@/components/avatar/UserAvatar";
import {
  archiveOfflineClient, CHANNEL_LABELS, fetchOfflineClients, phoneDigits, telegramInviteMessage, type OfflineClient,
} from "@/lib/offline-clients";
import { OfflineClientDialog } from "./OfflineClientDialog";

const channelIcon = { email: Mail, whatsapp: MessageCircle, sms: Smartphone, telegram: Send } as const;

/** Clients page: contacts of clients who don't use the app. */
export function OfflineClientsSection({ search }: { search: string }) {
  const [clients, setClients] = useState<OfflineClient[]>([]);
  const [loading, setLoading] = useState(true);
  const [dialog, setDialog] = useState<{ key: number; client: OfflineClient | null } | null>(null);
  const [invite, setInvite] = useState<OfflineClient | null>(null);
  const { profile } = useCurrentProfile();

  useEffect(() => {
    fetchOfflineClients()
      .then(setClients)
      .catch(err => { console.error(err); toast.error("Klienty bez aplikace se nepodařilo načíst."); })
      .finally(() => setLoading(false));
  }, []);

  const open = (client: OfflineClient | null) => setDialog(d => ({ key: (d?.key ?? 0) + 1, client }));
  const q = search.trim().toLowerCase();
  const filtered = clients.filter(c => !q || [c.full_name, c.email, c.phone].some(v => v?.toLowerCase().includes(q)));

  const remove = async (c: OfflineClient) => {
    if (!window.confirm(`Odebrat ${c.full_name} ze seznamu? Domluvené termíny v kalendáři zůstanou.`)) return;
    try {
      await archiveOfflineClient(c.id);
      setClients(list => list.filter(x => x.id !== c.id));
    } catch {
      toast.error("Klienta se nepodařilo odebrat.");
    }
  };

  return (
    <div className="mt-6 rounded-lg bg-card shadow-card overflow-hidden dark:border dark:border-border">
      <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-border bg-subtle">
        <div>
          <p className="label-caps text-sm text-foreground">Klienti bez aplikace ({clients.length})</p>
          <p className="text-xs text-muted-foreground">Termíny jim potvrdíme e-mailem nebo přes WhatsApp/SMS.</p>
        </div>
        <Button size="sm" variant="outline" className="gap-1.5 shrink-0" onClick={() => open(null)}>
          <Plus className="h-3.5 w-3.5" /> Přidat
        </Button>
      </div>
      {loading ? (
        <p className="p-6 text-center text-sm text-muted-foreground">Načítám…</p>
      ) : filtered.length === 0 ? (
        <p className="p-6 text-center text-sm text-muted-foreground">
          {clients.length ? "Nikdo neodpovídá hledání." : "Zatím žádní. Přidejte klienty, kteří aplikaci používat nechtějí."}
        </p>
      ) : (
        <div className="divide-y divide-border">
          {filtered.map(c => {
            const Icon = channelIcon[c.channel];
            const digits = phoneDigits(c.phone);
            return (
              <div key={c.id} className="flex items-center gap-3 px-4 py-3">
                <UserAvatar name={c.full_name} size={36} />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-foreground truncate">{c.full_name}</p>
                  <p className="flex items-center gap-1 text-xs text-muted-foreground truncate">
                    <Icon className="h-3 w-3 shrink-0" /> {CHANNEL_LABELS[c.channel]}
                    {c.channel === "telegram" && (c.telegram_chat_id ? " ✓ připojen" : " · nepřipojen")}
                    {c.email && ` · ${c.email}`}{c.phone && ` · ${c.phone}`}
                  </p>
                </div>
                {digits && (
                  <Button size="icon" variant="ghost" className="h-8 w-8" asChild aria-label={`Zavolat ${c.full_name}`}>
                    <a href={`tel:+${digits}`}><Phone className="h-4 w-4" /></a>
                  </Button>
                )}
                {c.channel === "telegram" && !c.telegram_chat_id && (
                  <Button size="sm" variant="outline" className="h-8 gap-1" onClick={() => setInvite(c)}>
                    <Send className="h-3.5 w-3.5" /> Pozvat
                  </Button>
                )}
                <Button size="icon" variant="ghost" className="h-8 w-8" aria-label="Upravit" onClick={() => open(c)}>
                  <Pencil className="h-4 w-4" />
                </Button>
                <Button size="icon" variant="ghost" className="h-8 w-8 text-muted-foreground" aria-label="Odebrat" onClick={() => remove(c)}>
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            );
          })}
        </div>
      )}
      <Dialog open={!!invite} onOpenChange={o => !o && setInvite(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Připojit Telegram</DialogTitle>
            <DialogDescription>
              Pošlete klientovi {invite?.full_name} odkaz. Po kliknutí a stisku Start v Telegramu mu budou potvrzení a připomínky chodit samy.
            </DialogDescription>
          </DialogHeader>
          {invite && (
            <ConfirmationShare client={invite} text={telegramInviteMessage(profile?.full_name ?? "", invite.telegram_link_token)} onShared={() => setInvite(null)} />
          )}
        </DialogContent>
      </Dialog>

      {dialog && (
        <OfflineClientDialog
          key={dialog.key}
          open
          onOpenChange={o => !o && setDialog(null)}
          client={dialog.client}
          onSaved={saved => setClients(list =>
            [...list.filter(x => x.id !== saved.id), saved].sort((a, b) => a.full_name.localeCompare(b.full_name, "cs")))}
        />
      )}
    </div>
  );
}
