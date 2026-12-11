import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { addDays, endOfDay, format, isToday, startOfDay } from "date-fns";
import { cs } from "date-fns/locale";
import { Bell, Check, ChevronLeft, Send } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { UserAvatar } from "@/components/avatar/UserAvatar";
import { ConfirmationShare } from "@/components/offline/ConfirmationShare";
import { cn } from "@/lib/utils";
import { from, requireUserId } from "@/lib/db";
import { supabase } from "@/integrations/supabase/client";
import {
  CONFIRMATION_LABELS, fetchConfirmations, requestConfirmation, sendsAutomatically,
  type OfflineClient, type SlotConfirmation,
} from "@/lib/offline-clients";

interface Row {
  slotId: string;
  start: Date;
  client: OfflineClient;
  confirmation: SlotConfirmation | null;
}

async function loadRows(): Promise<Row[]> {
  const coachId = await requireUserId();
  const now = new Date();
  const { data: slots, error } = await supabase.from("coach_slots")
    .select("id, start_time, offline_client_id, status")
    .eq("coach_id", coachId)
    .neq("status", "cancelled")
    .not("offline_client_id", "is", null)
    .gte("start_time", startOfDay(now).toISOString())
    .lte("start_time", endOfDay(addDays(now, 1)).toISOString())
    .order("start_time");
  if (error) throw error;
  const list = (slots ?? []) as { id: string; start_time: string; offline_client_id: string }[];
  if (list.length === 0) return [];
  const [{ data: clients }, confirmations] = await Promise.all([
    from("offline_clients").select("*").in("id", [...new Set(list.map(s => s.offline_client_id))]),
    fetchConfirmations(list.map(s => s.id)),
  ]);
  const byId = new Map(((clients ?? []) as OfflineClient[]).map(c => [c.id, c]));
  return list
    .filter(s => byId.has(s.offline_client_id))
    .map(s => {
      const c = confirmations.get(s.id);
      return {
        slotId: s.id,
        start: new Date(s.start_time),
        client: byId.get(s.offline_client_id)!,
        confirmation: c && (c.status as string) !== "cancelled" ? c : null,
      };
    });
}

/** Coach: today's and tomorrow's clients without the app, each reminded with one tap. */
export default function RemindersPage() {
  const [rows, setRows] = useState<Row[] | null>(null);

  const load = useCallback(() => {
    loadRows().then(setRows).catch(err => { console.error(err); toast.error("Připomínky se nepodařilo načíst."); setRows([]); });
  }, []);
  useEffect(load, [load]);

  const prepare = async (row: Row) => {
    try {
      await requestConfirmation(row.slotId, row.client.id);
      load();
    } catch {
      toast.error("Nepodařilo se připravit odkaz.");
    }
  };

  const markLocal = (slotId: string) => setRows(list => list?.map(r => r.slotId === slotId && r.confirmation
    ? { ...r, confirmation: { ...r.confirmation, reminder_sent_at: new Date().toISOString() } } : r) ?? null);

  const groups = [
    { title: "Dnes", items: (rows ?? []).filter(r => isToday(r.start)) },
    { title: "Zítra", items: (rows ?? []).filter(r => !isToday(r.start)) },
  ];
  const manualLeft = (rows ?? []).filter(r =>
    !sendsAutomatically(r.client) && r.confirmation?.status !== "declined" && !r.confirmation?.reminder_sent_at && isToday(r.start)).length;

  return (
    <div className="p-4 sm:p-6 max-w-2xl mx-auto animate-fade-in">
      <Link to="/calendar" className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ChevronLeft className="h-4 w-4" /> Kalendář
      </Link>
      <h1 className="text-[1.75rem] sm:text-3xl leading-tight text-foreground">Připomínky</h1>
      <p className="mt-1 mb-5 text-sm text-muted-foreground">
        Klienti bez aplikace na dnes a zítra. {manualLeft > 0 ? `Dnes zbývá připomenout ${manualLeft}.` : "Na dnes je hotovo."}
      </p>

      {rows === null && <p className="py-8 text-center text-sm text-muted-foreground">Načítám…</p>}
      {rows !== null && rows.length === 0 && (
        <div className="rounded-lg bg-card p-8 text-center shadow-card dark:border dark:border-border">
          <Bell className="mx-auto mb-2 h-6 w-6 text-muted-foreground" />
          <p className="text-sm text-muted-foreground">Dnes ani zítra nemáte trénink s klientem bez aplikace.</p>
        </div>
      )}

      {groups.filter(g => g.items.length).map(g => (
        <div key={g.title} className="mb-6">
          <p className="label-caps mb-2 text-sm text-muted-foreground">{g.title}</p>
          <div className="space-y-2.5">
            {g.items.map(row => {
              const auto = sendsAutomatically(row.client);
              const c = row.confirmation;
              const declined = c?.status === "declined";
              const done = !!c?.reminder_sent_at;
              return (
                <div key={row.slotId} className={cn(
                  "rounded-[1.25rem] bg-card p-3.5 shadow-card dark:rounded-md dark:border dark:border-border",
                  declined && "opacity-70",
                )}>
                  <div className="flex items-center gap-3">
                    <UserAvatar name={row.client.full_name} size={40} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-bold text-foreground">{row.client.full_name}</p>
                      <p className="text-xs text-muted-foreground">
                        <span className="font-mono font-bold text-foreground">{format(row.start, "H:mm")}</span>
                        {" · "}{format(row.start, "EEEE d. M.", { locale: cs })}
                        {c && ` · ${CONFIRMATION_LABELS[c.status]}`}
                      </p>
                    </div>
                    {done && !declined && (
                      <span className="label-caps flex items-center gap-1 rounded-full bg-accent px-2.5 py-1 text-[11px] text-accent-foreground dark:rounded-sm dark:bg-transparent dark:border dark:border-success dark:text-success">
                        <Check className="h-3 w-3" /> {auto ? "Odesláno" : "Připomenuto"}
                      </span>
                    )}
                  </div>
                  {declined ? (
                    <p className="mt-2 text-sm text-destructive">Nemůže přijít{c?.client_message ? `: „${c.client_message}“` : "."}</p>
                  ) : auto ? (
                    !done && (
                      <p className="mt-2 flex items-center gap-1.5 text-xs text-muted-foreground">
                        <Send className="h-3 w-3" /> Připomínka odejde automaticky {row.client.channel === "telegram" ? "do Telegramu" : "e-mailem"}.
                      </p>
                    )
                  ) : c ? (
                    <div className="mt-2.5">
                      <ConfirmationShare client={row.client} slotId={row.slotId} token={c.token} start={row.start}
                        kind="reminder" compact onShared={() => markLocal(row.slotId)} />
                    </div>
                  ) : (
                    <Button size="sm" variant="outline" className="mt-2.5" onClick={() => prepare(row)}>
                      Připravit připomínku
                    </Button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}
