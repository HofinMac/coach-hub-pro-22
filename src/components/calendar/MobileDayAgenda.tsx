import { addDays, addWeeks, format, isSameDay, isToday, startOfWeek, differenceInMinutes } from "date-fns";
import { cs } from "date-fns/locale";
import { ChevronLeft, ChevronRight, Clock, Plus } from "lucide-react";
import { cn } from "@/lib/utils";

export interface AgendaSlot {
  id: string;
  start_time: string;
  end_time: string;
  slot_type: string;
  status: string;
  capacity: number;
  booked_count: number;
  manual_client_name?: string | null;
  bookings: { status: string }[];
  /** Answer of a client without the app, if a confirmation was asked. */
  confirmation_status?: "pending" | "confirmed" | "declined" | null;
}

const typeLabels: Record<string, string> = { individual: "Individuální", online: "Online", group: "Skupinová" };

type Kind = "group" | "free" | "manual" | "booked" | "done";
const kindOf = (s: AgendaSlot): Kind =>
  s.status === "completed" || s.status === "no_show" ? "done"
    : s.slot_type === "group" ? "group"
    : s.manual_client_name?.trim() ? "manual"
    : s.status === "available" ? "free"
    : "booked";

/**
 * Phone calendar: a week strip (dots = number of lessons) and the chosen day's lessons
 * as cards, styled per kind: booked, group (with capacity), free, entered by hand.
 */
export function MobileDayAgenda({ date, onDateChange, slots, peopleOf, onSelect, onCreate }: {
  date: Date;
  onDateChange: (d: Date) => void;
  slots: AgendaSlot[];
  peopleOf: (s: AgendaSlot) => string;
  onSelect: (s: AgendaSlot) => void;
  onCreate: (day: Date, hour?: number) => void;
}) {
  const weekStart = startOfWeek(date, { weekStartsOn: 1 });
  const days = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  const active = slots.filter(s => s.status !== "cancelled");
  const daySlots = active
    .filter(s => isSameDay(new Date(s.start_time), date))
    .sort((a, b) => a.start_time.localeCompare(b.start_time));
  const now = new Date();
  const nowIndex = isToday(date) ? daySlots.findIndex(s => new Date(s.start_time) > now) : -1;

  const nowLine = (
    <div className="relative my-2 ml-14 h-0.5 bg-destructive" aria-label="Teď">
      <span className="absolute -left-1 -top-[3px] h-2 w-2 rounded-full bg-destructive" />
      <span className="absolute -left-14 -top-2 w-12 text-right font-mono text-[11px] font-bold text-destructive">{format(now, "H:mm")}</span>
    </div>
  );

  return (
    <div>
      <div className="mb-3 flex items-center gap-1">
        <button type="button" aria-label="Předchozí týden" onClick={() => onDateChange(addWeeks(date, -1))}
          className="flex h-9 w-7 shrink-0 items-center justify-center text-muted-foreground">
          <ChevronLeft className="h-4 w-4" />
        </button>
        <div className="grid flex-1 grid-cols-7 gap-1">
          {days.map(d => {
            const count = active.filter(s => isSameDay(new Date(s.start_time), d)).length;
            const selected = isSameDay(d, date);
            return (
              <button
                key={d.toISOString()}
                type="button"
                onClick={() => onDateChange(d)}
                aria-pressed={selected}
                className={cn(
                  "flex flex-col items-center rounded-2xl py-2 transition-colors dark:rounded-sm dark:border",
                  selected ? "bg-primary text-primary-foreground dark:border-primary" : "bg-card text-foreground dark:border-border",
                  !selected && isToday(d) && "ring-1 ring-primary",
                )}
              >
                <span className={cn("label-caps text-[11px]", selected ? "opacity-80" : "text-muted-foreground")}>
                  {format(d, "EEEEEE", { locale: cs })}
                </span>
                <span className="font-mono text-base font-bold tabular-nums">{format(d, "d")}</span>
                <span className="mt-0.5 flex h-1.5 gap-0.5">
                  {Array.from({ length: Math.min(count, 3) }, (_, i) => (
                    <i key={i} className={cn("h-1.5 w-1.5 rounded-full", selected ? "bg-highlight dark:bg-primary-foreground" : "bg-primary")} />
                  ))}
                </span>
              </button>
            );
          })}
        </div>
        <button type="button" aria-label="Další týden" onClick={() => onDateChange(addWeeks(date, 1))}
          className="flex h-9 w-7 shrink-0 items-center justify-center text-muted-foreground">
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>

      <p className="label-caps mb-2 text-sm text-muted-foreground first-letter:uppercase">
        {format(date, "EEEE d. MMMM", { locale: cs })}
        {daySlots.length > 0 && ` · ${daySlots.length} ${daySlots.length === 1 ? "lekce" : daySlots.length < 5 ? "lekce" : "lekcí"}`}
      </p>

      {daySlots.length === 0 && (
        <button type="button" onClick={() => onCreate(date)}
          className="flex w-full flex-col items-center gap-1 rounded-2xl border-2 border-dashed border-border p-8 text-sm text-muted-foreground dark:rounded-md">
          <Plus className="h-5 w-5" /> Tento den nemáte žádné lekce. Přidat termín
        </button>
      )}

      <div>
        {daySlots.map((s, i) => {
          const start = new Date(s.start_time);
          const end = new Date(s.end_time);
          const kind = kindOf(s);
          const people = peopleOf(s);
          const pending = s.bookings.some(b => b.status === "pending");
          const pct = s.capacity > 0 ? Math.min(100, Math.round((s.booked_count / s.capacity) * 100)) : 0;
          return (
            <div key={s.id}>
              {i === nowIndex && nowLine}
              <div className="mb-2.5 flex gap-2">
                <div className="w-12 shrink-0 pt-3 text-right">
                  <p className="font-mono text-[13px] font-bold tabular-nums text-foreground">{format(start, "H:mm")}</p>
                  <p className="text-[11px] text-muted-foreground">{differenceInMinutes(end, start)} min</p>
                </div>
                <button
                  type="button"
                  onClick={() => onSelect(s)}
                  className={cn(
                    "relative min-w-0 flex-1 rounded-[1.25rem] px-3.5 py-3 text-left transition-shadow hover:shadow-card dark:rounded-md dark:border-l-4",
                    kind === "booked" && "bg-card dark:border-l-primary",
                    kind === "group" && "bg-[#13201D] text-white dark:border-l-highlight dark:bg-[repeating-linear-gradient(-45deg,#26241e_0_8px,#22211c_8px_16px)]",
                    kind === "free" && "border-2 border-dashed border-border bg-transparent dark:border-l-4",
                    kind === "manual" && !s.confirmation_status && "bg-secondary dark:border-l-muted-foreground",
                    kind === "manual" && s.confirmation_status === "pending" && "border-2 border-dashed border-muted-foreground/40 bg-secondary/60 dark:border-l-4 dark:border-l-muted-foreground",
                    kind === "manual" && s.confirmation_status === "confirmed" && "bg-success/15 dark:bg-card dark:border-l-success",
                    kind === "manual" && s.confirmation_status === "declined" && "bg-destructive/10 dark:bg-card dark:border-l-destructive",
                    kind === "done" && "bg-card opacity-60 dark:border-l-success",
                  )}
                >
                  <span className="flex items-center gap-1.5">
                    <span className={cn("truncate text-[15px] font-bold dark:font-display dark:text-base dark:uppercase dark:tracking-wide", kind === "free" && "text-muted-foreground")}>
                      {kind === "free" ? "Volný termín" : people || typeLabels[s.slot_type] || "Termín"}
                    </span>
                    {pending && <Clock className="h-3.5 w-3.5 shrink-0 text-warning" aria-label="Čeká na schválení" />}
                  </span>
                  <span className={cn("mt-0.5 block text-xs", kind === "group" ? "text-white/70" : "text-muted-foreground")}>
                    {kind === "free" ? "Klepněte a obsaďte klientem"
                      : kind === "manual" ? (
                        s.confirmation_status === "pending" ? "Bez aplikace · čeká na potvrzení"
                          : s.confirmation_status === "confirmed" ? "Bez aplikace · potvrzeno ✓"
                          : s.confirmation_status === "declined" ? "Nemůže přijít ✕"
                          : "Mimo aplikaci · zapsáno ručně")
                      : kind === "done" ? "Odučeno"
                      : `${typeLabels[s.slot_type] ?? s.slot_type} · ${format(start, "H:mm")}–${format(end, "H:mm")}`}
                  </span>
                  {kind === "group" && (
                    <>
                      <span className="mt-2.5 block h-1.5 overflow-hidden rounded-full bg-white/15 dark:rounded-none">
                        <span className="block h-full rounded-full bg-highlight dark:rounded-none" style={{ width: `${pct}%` }} />
                      </span>
                      <span className="mt-1.5 flex justify-between text-xs font-bold">
                        <span>{s.booked_count} z {s.capacity} míst</span>
                        <span className="text-highlight">Detail →</span>
                      </span>
                    </>
                  )}
                </button>
              </div>
            </div>
          );
        })}
        {nowIndex === -1 && isToday(date) && daySlots.length > 0 && nowLine}
      </div>
    </div>
  );
}
