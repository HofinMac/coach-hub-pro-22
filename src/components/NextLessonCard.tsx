import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import { differenceInMinutes, format, isToday, isTomorrow } from "date-fns";
import { cs } from "date-fns/locale";
import { useResolvedTheme } from "@/lib/theme";

/** "za 18 min", "dnes v 10:30", "zítra v 8:00", "pátek 12. 12. v 9:00" */
export function whenLabel(start: Date, now = new Date()) {
  const minutes = differenceInMinutes(start, now);
  if (minutes <= 0) return "právě probíhá";
  if (minutes < 60) return `za ${minutes} min`;
  const time = format(start, "H:mm");
  if (isToday(start)) return `dnes v ${time}`;
  if (isTomorrow(start)) return `zítra v ${time}`;
  return `${format(start, "EEEE d. M.", { locale: cs })} v ${time}`;
}

function useNow(intervalMs = 30_000) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}

/** Big "next lesson" card at the top of the dashboards. */
export function NextLessonCard({ title, details, start, end, to, actionLabel = "Otevřít" }: {
  title: string;
  details: string;
  start: Date;
  end: Date;
  to: string;
  actionLabel?: string;
}) {
  const iron = useResolvedTheme() === "iron";
  const now = useNow();
  const kicker = `Další lekce · ${whenLabel(start, now)}`;
  const time = `${format(start, "H:mm")} – ${format(end, "H:mm")}`;

  if (iron) {
    return (
      <Link to={to} className="relative mb-4 block overflow-hidden rounded-md border border-border bg-gradient-to-br from-[#26282b] to-[#18191b] p-4 pl-6">
        <span className="hazard-stripes absolute inset-y-0 left-0 w-1.5" aria-hidden />
        <svg className="pointer-events-none absolute -right-6 top-2 opacity-10" width="200" height="100" viewBox="0 0 220 110" aria-hidden>
          <rect x="0" y="50" width="220" height="10" fill="#fff" />
          <rect x="30" y="5" width="26" height="100" rx="4" fill="#fff" />
          <rect x="164" y="5" width="26" height="100" rx="4" fill="#fff" />
        </svg>
        <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-muted-foreground">{kicker}</p>
        <p className="mt-1 pr-14 font-display text-2xl font-bold uppercase leading-tight text-foreground">{title}</p>
        <p className="mt-1 pr-14 text-sm text-muted-foreground">{time} · {details}</p>
        <span className="absolute bottom-4 right-4 flex h-11 w-11 items-center justify-center rounded-sm bg-primary text-primary-foreground" aria-label={actionLabel}>
          <ArrowRight className="h-5 w-5" />
        </span>
      </Link>
    );
  }

  return (
    <Link to={to} className="relative mb-4 block overflow-hidden rounded-[1.6rem] bg-[#13201D] p-5 text-white">
      <span className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-[radial-gradient(circle,#14897F_0,transparent_70%)] opacity-80" aria-hidden />
      <svg className="pointer-events-none absolute -bottom-20 -right-10 opacity-25" width="200" height="200" viewBox="0 0 200 200" aria-hidden>
        <circle cx="100" cy="100" r="80" stroke="#C9F04A" strokeWidth="18" fill="none" strokeDasharray="300 600" />
      </svg>
      <div className="relative">
        <p className="text-xs font-bold uppercase tracking-[0.12em] text-highlight">{kicker}</p>
        <p className="mt-1.5 font-display text-[1.75rem] leading-tight">{title}</p>
        <p className="mt-1 text-sm text-[#B9C4C0]">{time} · {details}</p>
        <div className="mt-4 flex justify-end">
          <span className="inline-flex h-10 items-center gap-1.5 rounded-full bg-highlight px-4 text-sm font-extrabold text-highlight-foreground">
            {actionLabel} <ArrowRight className="h-4 w-4" />
          </span>
        </div>
      </div>
    </Link>
  );
}
