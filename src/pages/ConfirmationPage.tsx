import { useEffect, useState } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import { format, parseISO } from "date-fns";
import { cs } from "date-fns/locale";
import { CalendarDays, Check, Loader2, Mail, MessageCircle, Phone, Send, X } from "lucide-react";
import { Logo } from "@/components/Logo";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { rpc } from "@/lib/db";
import { phoneDigits, telegramEnabled, telegramLink } from "@/lib/offline-clients";

interface ConfirmationInfo {
  status: "pending" | "confirmed" | "declined";
  client_name: string;
  client_message: string;
  coach_name: string;
  coach_phone: string | null;
  coach_email: string | null;
  start_time: string;
  end_time: string;
  slot_type: string;
  notes: string;
  closed: boolean;
  telegram_linked?: boolean;
  telegram_link_token?: string | null;
}

const slotTypeLabels: Record<string, string> = { individual: "Osobní trénink", online: "Online konzultace", group: "Skupinová lekce" };

const errorText = (err: unknown) => {
  const msg = (err as { message?: string })?.message ?? "";
  if (msg.includes("SLOT_CLOSED")) return "Trénink už začal nebo byl zrušen, odpověď už nejde změnit.";
  if (msg.includes("CONFIRMATION_NOT_FOUND")) return "Odkaz už neplatí. Ozvěte se prosím trenérovi.";
  return "Odpověď se nepodařilo uložit. Zkuste to prosím znovu.";
};

/**
 * Public page for clients without the app (/potvrzeni/:token?odpoved=ano|ne), linked from
 * confirmation e-mails, reminders and WhatsApp/SMS messages. Nothing is saved on load
 * (mail scanners open links); the client answers with a button.
 */
export default function ConfirmationPage() {
  const { token } = useParams();
  const [params] = useSearchParams();
  const preselected = params.get("odpoved") === "ano" ? true : params.get("odpoved") === "ne" ? false : null;

  const [info, setInfo] = useState<ConfirmationInfo | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "missing">("loading");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [justAnswered, setJustAnswered] = useState(false);
  const [declining, setDeclining] = useState(preselected === false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    rpc("get_slot_confirmation", { _token: token }).then(({ data, error }: { data: ConfirmationInfo | null; error: unknown }) => {
      if (error || !data) setState("missing");
      else { setInfo(data); setMessage(data.client_message ?? ""); setState("ready"); }
    });
  }, [token]);

  const answer = async (accept: boolean) => {
    setSaving(true);
    setError(null);
    const { data, error } = await rpc("respond_to_slot_confirmation", { _token: token, _accept: accept, _message: accept ? "" : message });
    setSaving(false);
    if (error) { setError(errorText(error)); return; }
    setInfo(data as ConfirmationInfo);
    setJustAnswered(true);
    setDeclining(false);
  };

  const digits = phoneDigits(info?.coach_phone);

  return (
    <div className="min-h-screen bg-background flex items-start sm:items-center justify-center p-4 safe-top">
      <div className="w-full max-w-md space-y-6 py-8">
        <Logo className="h-16 mx-auto" />

        {state === "loading" && (
          <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
        )}

        {state === "missing" && (
          <div className="rounded-lg bg-card shadow-card p-6 text-center space-y-2 dark:border dark:border-border">
            <h1 className="text-lg text-foreground">Termín nenalezen</h1>
            <p className="text-sm text-muted-foreground">Odkaz je neplatný, termín se změnil, nebo už proběhl. Ozvěte se prosím trenérovi.</p>
          </div>
        )}

        {state === "ready" && info && (
          <div className="rounded-lg bg-card shadow-card p-6 space-y-5 dark:border dark:border-border">
            <div className="space-y-1">
              <p className="text-sm text-muted-foreground">{info.coach_name} s vámi domluvil(a)</p>
              <h1 className="text-2xl text-foreground">{slotTypeLabels[info.slot_type] ?? "Trénink"}</h1>
              <p className="text-base font-semibold text-foreground flex items-center gap-2 first-letter:uppercase">
                <CalendarDays className="h-4 w-4 text-muted-foreground" />
                {format(parseISO(info.start_time), "EEEE d. MMMM, H:mm", { locale: cs })}–{format(parseISO(info.end_time), "H:mm")}
              </p>
              {info.notes && <p className="text-sm text-muted-foreground">{info.notes}</p>}
            </div>

            {info.status !== "pending" && (
              <div className={cn(
                "rounded-md p-3 text-sm font-medium flex items-start gap-2",
                info.status === "confirmed" ? "bg-success/10 text-success" : "bg-destructive/10 text-destructive",
              )}>
                {info.status === "confirmed" ? <Check className="h-4 w-4 mt-0.5" /> : <X className="h-4 w-4 mt-0.5" />}
                <span>
                  {info.status === "confirmed"
                    ? (justAnswered ? "Děkujeme, trenér ví, že přijdete." : "Trénink máte potvrzený.")
                    : (justAnswered ? "Děkujeme, trenér ví, že nemůžete přijít." : "Odpověděli jste, že nemůžete přijít.")}
                  {info.status === "declined" && info.client_message && (
                    <span className="block font-normal italic text-foreground/80">„{info.client_message}“</span>
                  )}
                </span>
              </div>
            )}

            {info.closed ? (
              <p className="text-sm text-muted-foreground">Trénink už začal nebo byl zrušen, odpověď už nejde změnit.</p>
            ) : declining ? (
              <div className="space-y-2">
                <p className="text-sm font-medium text-foreground">Nemůžete přijít? Napište trenérovi důvod (nepovinné):</p>
                <Textarea value={message} onChange={e => setMessage(e.target.value)} rows={3} maxLength={500}
                  placeholder="Např. jsem nemocný/á, omlouvám se" autoFocus />
                <div className="grid grid-cols-2 gap-2">
                  <Button variant="outline" onClick={() => setDeclining(false)} disabled={saving}>Zpět</Button>
                  <Button variant="destructive" onClick={() => answer(false)} disabled={saving} className="gap-2">
                    <X className="h-4 w-4" /> Odeslat omluvu
                  </Button>
                </div>
                {error && <p className="text-sm text-destructive">{error}</p>}
              </div>
            ) : (
              <div className="space-y-2">
                <p className="text-xs text-muted-foreground">
                  {info.status === "pending" ? "Potvrďte prosím termín:" : "Změnit odpověď:"}
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <Button
                    size="lg"
                    className={cn("gap-2", preselected === true && info.status === "pending" && "ring-2 ring-offset-2 ring-primary")}
                    disabled={saving || info.status === "confirmed"}
                    onClick={() => answer(true)}
                  >
                    <Check className="h-4 w-4" /> Potvrdit
                  </Button>
                  <Button size="lg" variant="outline" className="gap-2" disabled={saving} onClick={() => setDeclining(true)}>
                    <X className="h-4 w-4" /> Nemůžu přijít
                  </Button>
                </div>
                {error && <p className="text-sm text-destructive">{error}</p>}
              </div>
            )}

            {(digits || info.coach_email) && (
              <div className="border-t border-border pt-4 space-y-2">
                <p className="text-xs text-muted-foreground">Potřebujete něco domluvit s trenérem?</p>
                <div className="flex flex-wrap gap-2">
                  {digits && (
                    <Button variant="outline" size="sm" className="gap-1.5" asChild>
                      <a href={`tel:+${digits}`}><Phone className="h-3.5 w-3.5" /> Zavolat</a>
                    </Button>
                  )}
                  {digits && (
                    <Button variant="outline" size="sm" className="gap-1.5" asChild>
                      <a href={`https://wa.me/${digits}`} target="_blank" rel="noreferrer"><MessageCircle className="h-3.5 w-3.5" /> WhatsApp</a>
                    </Button>
                  )}
                  {info.coach_email && (
                    <Button variant="outline" size="sm" className="gap-1.5" asChild>
                      <a href={`mailto:${info.coach_email}`}><Mail className="h-3.5 w-3.5" /> E-mail</a>
                    </Button>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {state === "ready" && info && telegramEnabled && info.telegram_link_token && (
          <div className="rounded-lg bg-card shadow-card p-4 space-y-2 dark:border dark:border-border">
            <p className="text-sm font-medium text-foreground">Chcete potvrzení a připomínky dostávat do Telegramu?</p>
            <p className="text-xs text-muted-foreground">Stačí kliknout a v Telegramu dát Start. Zdarma, odhlásit se jde kdykoli.</p>
            <Button variant="outline" size="sm" className="gap-1.5" asChild>
              <a href={telegramLink(info.telegram_link_token)} target="_blank" rel="noreferrer"><Send className="h-3.5 w-3.5" /> Připojit Telegram</a>
            </Button>
          </div>
        )}

        <p className="text-center text-xs text-muted-foreground">
          Coach Hub – aplikaci instalovat nemusíte
        </p>
      </div>
    </div>
  );
}
