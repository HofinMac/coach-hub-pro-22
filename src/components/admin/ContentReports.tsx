import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Flag } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { from } from "@/lib/db";

interface Report {
  id: string;
  reporter_id: string;
  reported_user_id: string | null;
  context: string;
  reason: string;
  status: "open" | "resolved";
  created_at: string;
}

/** Admin: open content reports (DSA notices) with who reported whom. */
export function ContentReports({ names }: { names: Map<string, string> }) {
  const qc = useQueryClient();
  const { data: reports = [], isLoading } = useQuery({
    queryKey: ["admin-content-reports"],
    queryFn: async () => {
      const { data, error } = await from("content_reports").select("*").eq("status", "open").order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as Report[];
    },
  });

  const resolve = async (r: Report) => {
    const resolution = window.prompt("Jak bylo hlášení vyřešeno? (krátká poznámka)", "Prověřeno");
    if (resolution === null) return;
    const { error } = await from("content_reports")
      .update({ status: "resolved", resolution: resolution.slice(0, 1000), resolved_at: new Date().toISOString() })
      .eq("id", r.id);
    if (error) return toast.error("Nepodařilo se uložit.");
    qc.invalidateQueries({ queryKey: ["admin-content-reports"] });
  };

  const name = (id: string | null) => (id ? names.get(id) ?? "Neznámý uživatel" : "–");

  return (
    <div className="rounded-lg bg-card shadow-card mb-8 dark:border dark:border-border">
      <div className="flex items-center gap-2 p-4 border-b border-border">
        <Flag className="h-4 w-4 text-muted-foreground" />
        <h2 className="text-sm font-semibold text-foreground">Hlášení obsahu ({reports.length})</h2>
      </div>
      {isLoading ? (
        <p className="p-4 text-sm text-muted-foreground">Načítám…</p>
      ) : reports.length === 0 ? (
        <p className="p-4 text-sm text-muted-foreground">Žádná otevřená hlášení.</p>
      ) : (
        <div className="divide-y divide-border">
          {reports.map(r => (
            <div key={r.id} className="flex items-start gap-3 p-4">
              <div className="min-w-0 flex-1">
                <p className="text-sm text-foreground">
                  <strong>{name(r.reporter_id)}</strong> nahlásil(a) <strong>{name(r.reported_user_id)}</strong>
                  <span className="text-xs text-muted-foreground"> · {new Date(r.created_at).toLocaleString("cs-CZ")}</span>
                </p>
                <p className="mt-1 whitespace-pre-wrap text-sm text-muted-foreground">{r.reason}</p>
              </div>
              <Button size="sm" variant="outline" className="gap-1 shrink-0" onClick={() => resolve(r)}>
                <Check className="h-3.5 w-3.5" /> Vyřešeno
              </Button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
