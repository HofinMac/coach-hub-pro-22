import { useState, useEffect } from "react";
import logoHorizontal from "@/assets/logo-coachhub-horizontal.png";
import { Link, useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { GoogleSignIn } from "@/components/GoogleSignIn";
import { toast } from "sonner";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { AlertTriangle } from "lucide-react";

export default function LoginPage() {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [rememberMe, setRememberMe] = useState(true);
  const [loading, setLoading] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<string[]>([]);

  const routeAuthenticatedUser = async (userId: string) => {
    const { data: profile } = await supabase
      .from("profiles")
      .select("onboarding_done, role")
      .eq("id", userId)
      .single();

    if (profile && !profile.onboarding_done) {
      navigate(profile.role === "client" ? "/onboarding/klient" : "/onboarding/trener");
      return;
    }

    navigate(profile?.role === "client" ? "/klient" : "/dashboard");
  };

  useEffect(() => {
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if ((event === "SIGNED_IN" || event === "TOKEN_REFRESHED") && session?.user) {
        void routeAuthenticatedUser(session.user.id);
      }
    });

    void supabase.auth.getSession().then(({ data: { session } }) => {
      if (session?.user) {
        void routeAuthenticatedUser(session.user.id);
      }
    });

    return () => subscription.unsubscribe();
  }, [navigate]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    const errors: string[] = [];
    if (!email.trim()) errors.push("E-mail je povinný");
    if (!password.trim()) errors.push("Heslo je povinné");
    setFieldErrors(errors);
    if (errors.length > 0) return;

    setLoading(true);
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    setLoading(false);
    if (error) {
      toast.error(error.message);
      return;
    }

    if (!rememberMe) {
      sessionStorage.setItem("coach_hub_temp_session", "true");
    } else {
      sessionStorage.removeItem("coach_hub_temp_session");
    }

    await routeAuthenticatedUser(data.user.id);
  };


  return (
    <div className="min-h-screen bg-subtle flex items-center justify-center p-6">
      <div className="w-full max-w-sm">
        <div className="text-center mb-12">
          <Link to="/"><img src={logoHorizontal} alt="Coach Hub" className="h-24 mx-auto" /></Link>
          <p className="text-sm text-muted-foreground mt-2">Přihlaste se ke svému účtu</p>
          <Link to="/" className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground mt-3 transition-colors">
            ← Zpět na hlavní stránku
          </Link>
        </div>
        <form onSubmit={handleLogin} className="rounded-xl bg-card shadow-card p-6 space-y-4">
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

          <div className="space-y-2">
            <Label htmlFor="email">E-mail</Label>
            <Input id="email" type="email" value={email} onChange={e => { setEmail(e.target.value); setFieldErrors([]); }} placeholder="vas@email.cz" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="password">Heslo</Label>
            <Input id="password" type="password" value={password} onChange={e => { setPassword(e.target.value); setFieldErrors([]); }} placeholder="••••••••" />
          </div>
          <div className="flex items-center gap-2">
            <input
              id="remember"
              type="checkbox"
              checked={rememberMe}
              onChange={e => setRememberMe(e.target.checked)}
              className="h-4 w-4 rounded border-input text-primary focus:ring-ring"
            />
            <Label htmlFor="remember" className="text-sm font-normal text-muted-foreground cursor-pointer">Zapamatovat si mě</Label>
          </div>
          <Button type="submit" className="w-full mt-2" disabled={loading}>
            {loading ? "Přihlašuji..." : "Přihlásit se"}
          </Button>

          <GoogleSignIn />

          <p className="text-xs text-center text-muted-foreground">
            <Link to="/forgot-password" className="text-primary hover:underline font-medium">Zapomenuté heslo?</Link>
          </p>
          <p className="text-xs text-center text-muted-foreground">
            Nemáte účet?{" "}
            <Link to="/register" className="text-primary hover:underline font-medium">Zaregistrujte se</Link>
          </p>
        </form>
      </div>
    </div>
  );
}
