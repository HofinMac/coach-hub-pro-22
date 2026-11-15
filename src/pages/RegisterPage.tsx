import { useEffect, useState } from "react";
import { publicAppUrl } from "@/lib/app-url";
import logoHorizontal from "@/assets/logo-coachhub-horizontal.png";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { supabase } from "@/integrations/supabase/client";
import { GoogleSignIn } from "@/components/GoogleSignIn";
import { toast } from "sonner";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { AlertTriangle, ArrowLeft, Dumbbell, User } from "lucide-react";

type Stage = "role" | "form" | "client-blocked";

export default function RegisterPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const inviteToken = searchParams.get("invite");
  const [inviteCoachName, setInviteCoachName] = useState<string | null>(null);
  const [stage, setStage] = useState<Stage>(inviteToken ? "form" : "role");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [coachConfirm, setCoachConfirm] = useState(false);
  const [loading, setLoading] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<string[]>([]);
  const [duplicateEmail, setDuplicateEmail] = useState(false);

  useEffect(() => {
    if (!inviteToken) return;
    supabase.rpc("get_invite_coach_name" as any, { _token: inviteToken } as any).then(({ data }) => {
      if (data) setInviteCoachName(data as unknown as string);
    });
  }, [inviteToken]);

  const validate = () => {
    const errors: string[] = [];
    if (!name.trim()) errors.push("Celé jméno je povinné");
    if (!email.trim()) errors.push("E-mail je povinný");
    if (!password.trim()) errors.push("Heslo je povinné");
    else if (password.length < 6) errors.push("Heslo musí mít alespoň 6 znaků");
    if (!inviteToken && !coachConfirm) errors.push("Potvrďte, že se registrujete jako trenér");
    return errors;
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setDuplicateEmail(false);
    const errors = validate();
    setFieldErrors(errors);
    if (errors.length > 0) return;

    setLoading(true);
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: inviteToken ? { full_name: name, invite_token: inviteToken } : { full_name: name },
        emailRedirectTo: publicAppUrl(),
      },
    });
    setLoading(false);

    if (error) {
      // Detect duplicate email errors
      if (error.message.toLowerCase().includes("already registered") || error.message.toLowerCase().includes("already been registered")) {
        setDuplicateEmail(true);
        return;
      }
      toast.error(error.message);
      return;
    }

    // Supabase may return a user with fake session for existing email (no error but identities empty)
    if (data.user && data.user.identities && data.user.identities.length === 0) {
      setDuplicateEmail(true);
      return;
    }

    toast.success("Účet vytvořen!");
    navigate(inviteToken ? "/onboarding/klient" : "/onboarding/trener");
  };


  return (
    <div className="min-h-screen bg-subtle flex items-center justify-center p-6">
      <div className="w-full max-w-sm">
        <div className="text-center mb-12">
          <Link to="/"><img src={logoHorizontal} alt="Coach Hub" className="h-24 mx-auto" /></Link>
          <p className="text-sm text-muted-foreground mt-2">
            {stage === "role" && "Kdo se registruje?"}
            {stage === "client-blocked" && "Registrace klienta"}
            {stage === "form" &&
              (inviteToken
                ? inviteCoachName ? `${inviteCoachName} vás zve do Coach Hub` : "Vytvořte si klientský účet"
                : "Registrujete se jako trenér")}
          </p>
          <Link to="/" className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground mt-3 transition-colors">
            ← Zpět na hlavní stránku
          </Link>
        </div>

        {stage === "role" && (
          <div className="rounded-xl bg-card shadow-card p-6 space-y-3">
            <button
              type="button"
              onClick={() => setStage("form")}
              className="w-full text-left rounded-lg border border-border p-4 flex items-start gap-3 hover:border-primary hover:bg-subtle transition-colors"
            >
              <Dumbbell className="h-5 w-5 text-primary mt-0.5 shrink-0" />
              <div>
                <div className="font-semibold text-foreground">Jsem trenér</div>
                <div className="text-xs text-muted-foreground mt-0.5">Chci si vytvořit trenérský účet a spravovat klienty.</div>
              </div>
            </button>
            <button
              type="button"
              onClick={() => setStage("client-blocked")}
              className="w-full text-left rounded-lg border border-border p-4 flex items-start gap-3 hover:border-primary hover:bg-subtle transition-colors"
            >
              <User className="h-5 w-5 text-primary mt-0.5 shrink-0" />
              <div>
                <div className="font-semibold text-foreground">Jsem klient</div>
                <div className="text-xs text-muted-foreground mt-0.5">Registrace probíhá přes pozvánku od trenéra.</div>
              </div>
            </button>
          </div>
        )}

        {stage === "client-blocked" && (
          <div className="rounded-xl bg-card shadow-card p-6 space-y-4">
            <Alert>
              <AlertDescription className="text-sm">
                Jako klient se můžete zaregistrovat pouze přes pozvánkový odkaz od svého trenéra. Bez tohoto odkazu tady registraci dokončit nejde — požádejte svého trenéra, ať vám odkaz zašle.
              </AlertDescription>
            </Alert>
            <Button type="button" variant="outline" className="w-full gap-1.5" onClick={() => setStage("role")}>
              <ArrowLeft className="h-3.5 w-3.5" /> Zpět
            </Button>
            <p className="text-xs text-center text-muted-foreground">
              Už máte účet?{" "}
              <Link to="/login" className="text-primary hover:underline font-medium">Přihlaste se</Link>
            </p>
          </div>
        )}

        {stage === "form" && (
          <form onSubmit={handleRegister} className="rounded-xl bg-card shadow-card p-6 space-y-4">
            {!inviteToken && (
              <div className="rounded-lg bg-primary/5 border border-primary/20 px-3 py-2 text-center">
                <p className="text-sm font-semibold text-primary">Registrujete se jako trenér</p>
              </div>
            )}

            {fieldErrors.length > 0 && (
              <Alert variant="destructive">
                <AlertTriangle className="h-4 w-4" />
                <AlertDescription>
                  <ul className="list-disc pl-4 text-xs space-y-0.5">
                    {fieldErrors.map((err, i) => <li key={i}>{err}</li>)}
                  </ul>
                </AlertDescription>
              </Alert>
            )}

            {duplicateEmail && (
              <Alert variant="destructive">
                <AlertTriangle className="h-4 w-4" />
                <AlertDescription className="text-xs">
                  Tento e-mail je již zaregistrován.{" "}
                  <Link to="/login" className="font-semibold underline text-primary">Přihlaste se zde</Link>
                </AlertDescription>
              </Alert>
            )}

            <div className="space-y-2">
              <Label htmlFor="name">Celé jméno *</Label>
              <Input id="name" value={name} onChange={e => { setName(e.target.value); setFieldErrors([]); }} placeholder="Jan Novák" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="email">E-mail *</Label>
              <Input id="email" type="email" value={email} onChange={e => { setEmail(e.target.value); setFieldErrors([]); setDuplicateEmail(false); }} placeholder="vas@email.cz" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="password">Heslo *</Label>
              <Input id="password" type="password" value={password} onChange={e => { setPassword(e.target.value); setFieldErrors([]); }} placeholder="••••••••" />
            </div>

            {!inviteToken && (
              <label className="flex items-start gap-2 cursor-pointer">
                <Checkbox
                  checked={coachConfirm}
                  onCheckedChange={checked => { setCoachConfirm(checked === true); setFieldErrors([]); }}
                  className="mt-0.5"
                />
                <span className="text-xs text-muted-foreground">Rozumím, že se registruji jako trenér</span>
              </label>
            )}

            <Button type="submit" className="w-full mt-2" disabled={loading || (!inviteToken && !coachConfirm)}>
              {loading ? "Vytvářím účet..." : "Vytvořit účet"}
            </Button>

            {!inviteToken && (
              <>
                <GoogleSignIn />

                <Button type="button" variant="ghost" className="w-full gap-1.5 text-xs text-muted-foreground" onClick={() => setStage("role")}>
                  <ArrowLeft className="h-3.5 w-3.5" /> Zpět na výběr role
                </Button>
              </>
            )}

            <p className="text-xs text-center text-muted-foreground">
              Už máte účet?{" "}
              <Link to="/login" className="text-primary hover:underline font-medium">Přihlaste se</Link>
            </p>
          </form>
        )}
      </div>
    </div>
  );
}
