import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { differenceInMinutes } from "date-fns";
import { Check, ChevronLeft, Minus, Plus, RotateCcw, SkipForward } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { LogWorkoutDialog } from "@/components/WorkoutSessionPrompt";
import { cn } from "@/lib/utils";
import { useResolvedTheme } from "@/lib/theme";
import { from, type WorkoutPlanRow } from "@/lib/db";
import { buildSteps, exerciseStates, setStates } from "@/lib/workout-session";

interface Progress { done: number; startedAt: string }
interface Rest { until: number; total: number }

const storageKey = (planId: string) => `coach-hub-workout:${planId}`;

function loadProgress(planId: string): Progress {
  try {
    const raw = localStorage.getItem(storageKey(planId));
    if (raw) return JSON.parse(raw) as Progress;
  } catch { /* storage unavailable */ }
  return { done: 0, startedAt: new Date().toISOString() };
}

const fmt = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.max(0, sec) % 60).padStart(2, "0")}`;

/** Keeps the screen on during the workout where the browser allows it. */
function useWakeLock() {
  useEffect(() => {
    let lock: { release: () => Promise<void> } | null = null;
    const nav = navigator as Navigator & { wakeLock?: { request: (t: "screen") => Promise<{ release: () => Promise<void> }> } };
    const request = () => nav.wakeLock?.request("screen").then(l => { lock = l; }).catch(() => {});
    request();
    const onVisible = () => { if (document.visibilityState === "visible") request(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => { document.removeEventListener("visibilitychange", onVisible); lock?.release().catch(() => {}); };
  }, []);
}

function RestRing({ remaining, total, iron }: { remaining: number; total: number; iron: boolean }) {
  const r = 64;
  const c = 2 * Math.PI * r;
  const frac = total > 0 ? Math.max(0, Math.min(1, remaining / total)) : 0;
  return (
    <svg width="150" height="150" viewBox="0 0 150 150" aria-hidden>
      <circle cx="75" cy="75" r={r} fill="none" stroke={iron ? "#232427" : "rgba(255,255,255,.15)"} strokeWidth="10" />
      <circle cx="75" cy="75" r={r} fill="none" stroke={iron ? "#FF6B1A" : "#C9F04A"} strokeWidth="10"
        strokeDasharray={c} strokeDashoffset={c * (1 - frac)} strokeLinecap={iron ? "butt" : "round"}
        transform="rotate(-90 75 75)" style={{ transition: "stroke-dashoffset .25s linear" }} />
      {iron && (
        <g stroke="#3A3D42" strokeWidth="2">
          <line x1="75" y1="3" x2="75" y2="9" /><line x1="147" y1="75" x2="141" y2="75" />
          <line x1="75" y1="147" x2="75" y2="141" /><line x1="3" y1="75" x2="9" y2="75" />
        </g>
      )}
    </svg>
  );
}

/** Live workout for a client: set by set, with a rest countdown and supersets in rounds. */
export default function WorkoutSessionPage() {
  const { planId = "" } = useParams();
  const navigate = useNavigate();
  const iron = useResolvedTheme() === "iron";
  const [plan, setPlan] = useState<WorkoutPlanRow | null>(null);
  const [loading, setLoading] = useState(true);
  const [progress, setProgress] = useState<Progress>(() => loadProgress(planId));
  const [rest, setRest] = useState<Rest | null>(null);
  const [now, setNow] = useState(Date.now());
  const [logOpen, setLogOpen] = useState(false);
  useWakeLock();

  useEffect(() => {
    from("workout_plans")
      .select("id, coach_id, client_id, title, description, status, exercises, completed_at, created_at, updated_at")
      .eq("id", planId)
      .maybeSingle()
      .then(({ data, error }: { data: WorkoutPlanRow | null; error: unknown }) => {
        if (error || !data) toast.error("Trénink se nepodařilo načíst.");
        setPlan(data);
        setLoading(false);
      });
  }, [planId]);

  useEffect(() => {
    try { localStorage.setItem(storageKey(planId), JSON.stringify(progress)); } catch { /* storage unavailable */ }
  }, [planId, progress]);

  const exercises = useMemo(() => plan?.exercises ?? [], [plan]);
  const steps = useMemo(() => buildSteps(exercises), [exercises]);
  const states = exerciseStates(exercises, steps, progress.done);
  const current = steps[progress.done];
  const finished = steps.length > 0 && progress.done >= steps.length;
  const doneCount = states.filter(s => s === "done").length;

  const remaining = rest ? Math.ceil((rest.until - now) / 1000) : 0;
  useEffect(() => {
    if (!rest) return;
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, [rest]);
  useEffect(() => {
    if (rest && remaining <= 0) {
      setRest(null);
      navigator.vibrate?.([200, 100, 200]);
    }
  }, [rest, remaining]);

  const completeSet = useCallback(() => {
    if (!current) return;
    setProgress(p => ({ ...p, done: p.done + 1 }));
    if (current.restAfter > 0) {
      setNow(Date.now());
      setRest({ until: Date.now() + current.restAfter * 1000, total: current.restAfter });
    }
  }, [current]);

  const adjustRest = (sec: number) => setRest(r => (r ? { until: r.until + sec * 1000, total: Math.max(1, r.total + sec) } : r));
  const restart = () => { setRest(null); setProgress({ done: 0, startedAt: new Date().toISOString() }); };
  const minutes = Math.max(1, differenceInMinutes(new Date(), new Date(progress.startedAt)));

  if (loading) return <p className="p-8 text-center text-sm text-muted-foreground">Načítám…</p>;
  if (!plan || steps.length === 0) {
    return (
      <div className="p-6 text-center space-y-3">
        <p className="text-sm text-muted-foreground">Tento plán nemá žádné cviky.</p>
        <Link to="/klient/treninky" className="text-sm font-medium text-primary">Zpět na tréninky</Link>
      </div>
    );
  }

  const next = current ? exercises[current.exerciseIndex] : null;

  return (
    <div className="mx-auto max-w-lg p-4 animate-fade-in">
      <div className="mb-3 flex items-center justify-between">
        <Link to="/klient/treninky" aria-label="Zpět"
          className="flex h-11 w-11 items-center justify-center rounded-full bg-card shadow-card dark:rounded-md dark:border dark:border-border">
          <ChevronLeft className="h-5 w-5" />
        </Link>
        <span className="label-caps rounded-full bg-accent px-3 py-1.5 text-xs text-accent-foreground dark:rounded-sm dark:bg-transparent dark:text-primary">
          {Math.min(doneCount + (finished ? 0 : 1), exercises.length)} / {exercises.length} cviků
        </span>
        <button type="button" onClick={restart} aria-label="Začít znovu"
          className="flex h-11 w-11 items-center justify-center rounded-full bg-card shadow-card dark:rounded-md dark:border dark:border-border">
          <RotateCcw className="h-4 w-4" />
        </button>
      </div>

      {/* Header card: rest countdown, next set or done */}
      <div className={cn(
        "relative overflow-hidden p-5",
        iron ? "rounded-md border border-border bg-gradient-to-br from-[#26282b] to-[#18191b]" : "rounded-[1.75rem] bg-gradient-to-br from-[#0D6E66] to-[#13201D] text-white",
      )}>
        <p className={cn("text-xs font-bold uppercase tracking-[0.12em]", iron ? "font-mono text-primary" : "text-highlight")}>{plan.title}</p>
        {finished ? (
          <div className="py-4">
            <p className="font-display text-3xl">Hotovo! 💪</p>
            <p className={cn("mt-1 text-sm", iron ? "text-muted-foreground" : "text-white/70")}>Trénink trval asi {minutes} min. Zapište si, jak to šlo.</p>
          </div>
        ) : rest ? (
          <div className="mt-2 flex items-center gap-4">
            <div className="relative">
              <RestRing remaining={remaining} total={rest.total} iron={iron} />
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className={cn("label-caps text-[11px]", iron ? "text-muted-foreground" : "text-white/70")}>Pauza</span>
                <span className="font-mono text-4xl font-bold tabular-nums">{fmt(remaining)}</span>
              </div>
            </div>
            <div className="space-y-2">
              <p className={cn("text-sm", iron ? "text-muted-foreground" : "text-white/70")}>Další:</p>
              <p className="font-semibold leading-tight">{next?.exerciseName}</p>
              <div className="flex gap-1.5">
                <button type="button" onClick={() => adjustRest(-15)} aria-label="Zkrátit pauzu o 15 s"
                  className="flex h-9 w-9 items-center justify-center rounded-full bg-white/15 dark:rounded-sm dark:bg-secondary"><Minus className="h-4 w-4" /></button>
                <button type="button" onClick={() => adjustRest(15)} aria-label="Prodloužit pauzu o 15 s"
                  className="flex h-9 w-9 items-center justify-center rounded-full bg-white/15 dark:rounded-sm dark:bg-secondary"><Plus className="h-4 w-4" /></button>
              </div>
            </div>
          </div>
        ) : (
          <div className="mt-2">
            {current?.supersetTag && <p className={cn("label-caps text-xs", iron ? "text-highlight" : "text-highlight")}>Supersérie {current.supersetTag}</p>}
            <p className="font-display text-3xl leading-tight">{next?.exerciseName}</p>
            <p className={cn("mt-1 font-mono text-sm", iron ? "text-muted-foreground" : "text-white/75")}>
              {current?.supersetTag ? "Kolo" : "Série"} {current?.set} z {current?.totalSets} · {next?.reps} opakování
            </p>
          </div>
        )}
      </div>

      {/* Exercises */}
      <div className="mt-3 space-y-2.5">
        {exercises.map((ex, i) => {
          const state = states[i];
          const sets = setStates(steps, progress.done, i);
          const supersetTag = steps.find(s => s.exerciseIndex === i)?.supersetTag;
          return (
            <div key={i} className={cn(
              "rounded-[1.4rem] bg-card p-3.5 shadow-card dark:rounded-md dark:border dark:border-border",
              state === "done" && "opacity-55",
              state === "current" && "outline outline-2 outline-primary dark:outline-0 dark:border-primary dark:shadow-[inset_4px_0_0_hsl(var(--primary))]",
            )}>
              {supersetTag && <p className="label-caps mb-1 text-[11px] text-primary dark:text-highlight">Supersérie {supersetTag}</p>}
              <div className="flex items-center justify-between gap-2">
                <p className="font-bold dark:font-display dark:text-lg dark:uppercase dark:tracking-wide">{ex.exerciseName}</p>
                {state === "done"
                  ? <span className="label-caps rounded-full bg-accent px-2.5 py-1 text-[11px] text-accent-foreground dark:rounded-sm dark:bg-transparent dark:border dark:border-success dark:text-success">Hotovo</span>
                  : <span className="font-mono text-sm text-muted-foreground">{ex.sets} × {ex.reps}</span>}
              </div>
              {state === "current" && (
                <div className="mt-2.5 flex gap-1.5">
                  {sets.map(s => (
                    <span key={s.set} className={cn(
                      "flex-1 rounded-xl py-1.5 text-center font-mono text-[13px] font-bold dark:rounded-sm",
                      s.state === "done" && "bg-accent text-accent-foreground dark:bg-[#20301f] dark:text-success",
                      s.state === "current" && "bg-highlight text-highlight-foreground dark:bg-primary dark:text-primary-foreground",
                      s.state === "pending" && "bg-muted text-muted-foreground",
                    )}>
                      {ex.reps}{s.state === "done" && " ✓"}
                    </span>
                  ))}
                </div>
              )}
              {state === "current" && ex.notes && <p className="mt-2 text-xs italic text-muted-foreground">{ex.notes}</p>}
            </div>
          );
        })}
      </div>

      <div className="sticky bottom-24 mt-4 dark:bottom-20">
        {finished ? (
          <Button size="lg" className="h-14 w-full rounded-full text-base font-extrabold dark:rounded-md dark:font-display dark:uppercase dark:tracking-widest" onClick={() => setLogOpen(true)}>
            <Check className="mr-2 h-5 w-5" /> Dokončit a zapsat
          </Button>
        ) : rest ? (
          <Button size="lg" variant="outline" className="h-14 w-full rounded-full bg-card text-base font-bold dark:rounded-md" onClick={() => setRest(null)}>
            <SkipForward className="mr-2 h-5 w-5" /> Přeskočit pauzu
          </Button>
        ) : (
          <Button size="lg" onClick={completeSet}
            className="h-14 w-full rounded-full bg-[#13201D] text-base font-extrabold text-white hover:bg-[#13201D]/90 dark:rounded-md dark:bg-primary dark:text-primary-foreground dark:font-display dark:uppercase dark:tracking-widest">
            Série hotová <Check className="ml-2 h-5 w-5" />
          </Button>
        )}
      </div>

      {logOpen && (
        <LogWorkoutDialog
          open
          onOpenChange={setLogOpen}
          plans={[{ id: plan.id, title: plan.title }]}
          defaultPlanId={plan.id}
          defaultDuration={minutes}
          onLogged={() => {
            try { localStorage.removeItem(storageKey(planId)); } catch { /* storage unavailable */ }
            toast.success("Trénink zapsán. Skvělá práce!");
            navigate("/klient/treninky");
          }}
        />
      )}
    </div>
  );
}
