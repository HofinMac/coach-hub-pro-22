import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { format, parseISO } from "date-fns";
import { cs } from "date-fns/locale";
import { Download, HeartPulse, ShieldCheck, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { requireUserId } from "@/lib/db";
import { deleteMyAccount, exportMyData, fetchHealthConsent, setHealthConsent } from "@/lib/privacy";

/** Settings: data export, health data consent (clients) and account deletion. */
export function PrivacyCard({ isClient }: { isClient: boolean }) {
  const navigate = useNavigate();
  const [consentAt, setConsentAt] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [confirmText, setConfirmText] = useState("");
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (!isClient) return;
    requireUserId().then(fetchHealthConsent).then(setConsentAt).catch(() => {});
  }, [isClient]);

  const toggleConsent = async (on: boolean) => {
    if (!on && !window.confirm("Odvolat souhlas? Údaje o zraněních a omezeních z vašeho dotazníku smažeme a trenér je přestane vidět.")) return;
    try {
      setConsentAt(await setHealthConsent(on));
      toast.success(on ? "Souhlas udělen" : "Souhlas odvolán, údaje o zdraví jsme smazali");
    } catch {
      toast.error("Nepodařilo se uložit.");
    }
  };

  const doExport = async () => {
    setExporting(true);
    try {
      await exportMyData();
      toast.success("Data jsme stáhli do souboru JSON");
    } catch {
      toast.error("Export se nepodařil.");
    } finally {
      setExporting(false);
    }
  };

  const doDelete = async () => {
    setDeleting(true);
    try {
      await deleteMyAccount();
      toast.success("Účet je smazaný. Děkujeme, že jste Coach Hub vyzkoušeli.");
      navigate("/", { replace: true });
    } catch (err) {
      console.error(err);
      toast.error("Účet se nepodařilo smazat. Zkuste to prosím znovu.");
      setDeleting(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg flex items-center gap-2">
          <ShieldCheck className="h-5 w-5" /> Soukromí a data
        </CardTitle>
        <CardDescription>Vaše údaje, souhlasy a smazání účtu</CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        {isClient && (
          <div className="flex items-start justify-between gap-4">
            <div className="space-y-1">
              <p className="flex items-center gap-2 text-sm font-medium text-foreground">
                <HeartPulse className="h-4 w-4 text-muted-foreground" /> Souhlas se zpracováním údajů o zdraví
              </p>
              <p className="text-xs text-muted-foreground">
                Údaje o zraněních a omezeních vidí jen váš trenér a použije je k přípravě tréninku.
                {consentAt && ` Uděleno ${format(parseISO(consentAt), "d. M. yyyy", { locale: cs })}.`}
              </p>
            </div>
            <Switch checked={!!consentAt} onCheckedChange={toggleConsent} aria-label="Souhlas se zpracováním údajů o zdraví" />
          </div>
        )}

        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1">
            <p className="text-sm font-medium text-foreground">Stáhnout moje data</p>
            <p className="text-xs text-muted-foreground">Všechny údaje, které o vás aplikace má, v jednom souboru.</p>
          </div>
          <Button variant="outline" size="sm" className="gap-1.5 shrink-0" disabled={exporting} onClick={doExport}>
            <Download className="h-3.5 w-3.5" /> {exporting ? "Připravuji…" : "Stáhnout"}
          </Button>
        </div>

        <div className="flex items-start justify-between gap-4 rounded-md border border-destructive/30 p-3">
          <div className="space-y-1">
            <p className="text-sm font-medium text-destructive">Smazat účet</p>
            <p className="text-xs text-muted-foreground">
              {isClient
                ? "Smaže váš účet, rezervace, plány, zprávy a záznamy pokroku. Nejde vrátit."
                : "Smaže váš účet a všechna data: klienty, kalendář, plány, zprávy a platby. Nejde vrátit."}
            </p>
          </div>
          <Button variant="outline" size="sm" className="gap-1.5 shrink-0 text-destructive" onClick={() => { setConfirmText(""); setDeleteOpen(true); }}>
            <Trash2 className="h-3.5 w-3.5" /> Smazat
          </Button>
        </div>
      </CardContent>

      <Dialog open={deleteOpen} onOpenChange={o => !deleting && setDeleteOpen(o)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Opravdu smazat účet?</DialogTitle>
            <DialogDescription>
              Smazání je trvalé a data už nepůjde obnovit. Pokud si je chcete nechat, nejdřív si je stáhněte.
              Pro potvrzení napište <strong>SMAZAT</strong>.
            </DialogDescription>
          </DialogHeader>
          <Input value={confirmText} onChange={e => setConfirmText(e.target.value)} placeholder="SMAZAT" autoFocus aria-label="Potvrzení smazání" />
          <DialogFooter>
            <Button variant="outline" disabled={deleting} onClick={() => setDeleteOpen(false)}>Zrušit</Button>
            <Button variant="destructive" disabled={deleting || confirmText.trim().toUpperCase() !== "SMAZAT"} onClick={doDelete}>
              {deleting ? "Mažu…" : "Smazat účet"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
