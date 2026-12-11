import { useState } from "react";
import { Flag } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { reportContent } from "@/lib/privacy";

/** "Nahlásit" button + dialog (Digital Services Act notice): goes to the admins. */
export function ReportButton({ reportedUserId, label = "Nahlásit" }: { reportedUserId: string | null; label?: string }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [sending, setSending] = useState(false);

  const send = async () => {
    if (reason.trim().length < 3) return toast.error("Popište prosím, co se stalo.");
    setSending(true);
    try {
      await reportContent(reportedUserId, reason);
      toast.success("Děkujeme, hlášení jsme přijali a prověříme ho.");
      setOpen(false);
      setReason("");
    } catch (err) {
      const msg = (err as { message?: string })?.message ?? "";
      toast.error(msg.includes("DAILY_LIMIT") ? "Dnes už jste poslali hodně hlášení, zkuste to zítra." : "Hlášení se nepodařilo odeslat.");
    } finally {
      setSending(false);
    }
  };

  return (
    <>
      <Button variant="ghost" size="sm" className="h-8 gap-1.5 text-muted-foreground" onClick={() => setOpen(true)}>
        <Flag className="h-3.5 w-3.5" /> {label}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Nahlásit nevhodný obsah</DialogTitle>
            <DialogDescription>
              Obtěžování, nezákonný obsah nebo něco jiného, co by tu nemělo být. Hlášení uvidí jen správci aplikace.
            </DialogDescription>
          </DialogHeader>
          <Textarea value={reason} onChange={e => setReason(e.target.value)} rows={4} maxLength={1000}
            placeholder="Co se stalo? Případně kdy a ve které zprávě." autoFocus />
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>Zrušit</Button>
            <Button onClick={send} disabled={sending}>{sending ? "Odesílám…" : "Odeslat hlášení"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
