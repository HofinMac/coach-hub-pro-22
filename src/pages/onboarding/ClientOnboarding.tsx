import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { toast } from "sonner";
import { format } from "date-fns";
import { User, Target, Activity, CheckCircle2, ArrowRight, ArrowLeft } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Checkbox } from "@/components/ui/checkbox";
import { setHealthConsent } from "@/lib/privacy";
import { AvatarEditor, type AvatarChoice } from "@/components/avatar/AvatarEditor";
import { CrestBadge, PlateBadge } from "@/components/avatar/Badges";
import { from } from "@/lib/db";

/** Parses "75", "75,5" or "75.5"; returns null for empty / invalid input. */
const parseNumber = (value: string): number | null => {
  const n = Number(value.trim().replace(",", "."));
  return value.trim() !== "" && Number.isFinite(n) ? n : null;
};

const STEPS = [
  { icon: User, label: "O tobě" },
  { icon: Activity, label: "Současný stav" },
  { icon: Target, label: "Cíle a preference" },
  { icon: CheckCircle2, label: "Shrnutí" },
];

const goalOptions = [
  "Zhubnout", "Nabrat svaly", "Zlepšit kondici", "Zvýšit sílu",
  "Rehabilitace po zranění", "Příprava na závody", "Celkové zdraví",
  "Zlepšit mobilitu", "Stres management",
];

const injuryOptions = [
  "Žádná zranění", "Koleno", "Rameno", "Záda (bederní)", "Záda (hrudní)",
  "Kyčle", "Kotník", "Loket", "Krční páteř", "Jiné",
];

const experienceOptions = [
  { value: "none", label: "Žádné – nikdy jsem necvičil/a" },
  { value: "beginner", label: "Začátečník – pár měsíců" },
  { value: "intermediate", label: "Středně pokročilý – 1-3 roky" },
  { value: "advanced", label: "Pokročilý – 3+ let pravidelně" },
];

export default function ClientOnboarding() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [step, setStep] = useState(0);
  const [userId, setUserId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Step 1 – about you
  const [fullName, setFullName] = useState("");
  const [age, setAge] = useState("");
  const [gender, setGender] = useState("");
  const [phone, setPhone] = useState("");
  const [profilePhoto, setProfilePhoto] = useState<string | null>(null);
  const [avatarStyle, setAvatarStyle] = useState<AvatarChoice["style"]>("plate");
  const [avatarSymbol, setAvatarSymbol] = useState<AvatarChoice["symbol"]>("dumbbell");

  // Step 2 – current state
  const [weight, setWeight] = useState("");
  const [height, setHeight] = useState("");
  const [experience, setExperience] = useState("");
  const [injuries, setInjuries] = useState<string[]>([]);
  // GDPR art. 9: injuries are health data, kept only with explicit consent.
  const [healthConsent, setHealthConsentChecked] = useState(false);
  const [ageConfirmed, setAgeConfirmed] = useState(false);
  const [injuryDetail, setInjuryDetail] = useState("");
  const [currentActivity, setCurrentActivity] = useState("");

  // Step 3 – goals
  const [goals, setGoals] = useState<string[]>([]);
  const [goalDetail, setGoalDetail] = useState("");
  const [preferredDays, setPreferredDays] = useState("");
  const [preferredTime, setPreferredTime] = useState("");

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => {
      if (!data.user) {
        navigate("/login");
        return;
      }
      setUserId(data.user.id);
      setFullName(prev => prev || data.user.user_metadata?.full_name || "");
    });
  }, [navigate]);

  const toggleInjury = (i: string) => {
    if (i === "Žádná zranění") {
      setInjuries(prev => prev.includes(i) ? [] : [i]);
      return;
    }
    setInjuries(prev => {
      const without = prev.filter(x => x !== "Žádná zranění");
      return without.includes(i) ? without.filter(x => x !== i) : [...without, i];
    });
  };

  const toggleGoal = (g: string) =>
    setGoals(prev => prev.includes(g) ? prev.filter(x => x !== g) : [...prev, g]);

  const uploadPhotoToStorage = async (dataUrl: string): Promise<string> => {
    if (!userId) return "";
    const base64 = dataUrl.split(",")[1];
    const mimeMatch = dataUrl.match(/data:(.*?);/);
    const mime = mimeMatch?.[1] || "image/jpeg";
    const ext = mime.split("/")[1] || "jpg";
    const byteChars = atob(base64);
    const byteArray = new Uint8Array(byteChars.length);
    for (let i = 0; i < byteChars.length; i++) byteArray[i] = byteChars.charCodeAt(i);
    const blob = new Blob([byteArray], { type: mime });
    const path = `${userId}/profile.${ext}`;
    const { error } = await supabase.storage.from("profile-assets").upload(path, blob, { upsert: true });
    if (error) { console.error(error); return ""; }
    const { data } = supabase.storage.from("profile-assets").getPublicUrl(path);
    return data.publicUrl;
  };

  const canProceed = () => {
    if (step === 0) return fullName.trim().length > 0 && ageConfirmed;
    if (step === 1) return experience !== "";
    if (step === 2) return goals.length > 0;
    return true;
  };

  const handleFinish = async () => {
    if (!userId) return;
    setSaving(true);
    let profilePhotoUrl = "";
    if (profilePhoto) profilePhotoUrl = await uploadPhotoToStorage(profilePhoto);
    const { error } = await supabase
      .from("profiles")
      .update({
        full_name: fullName,
        profile_photo_url: profilePhotoUrl,
        avatar_style: avatarStyle,
        avatar_symbol: avatarSymbol,
        phone: phone.trim() || null,
        onboarding_done: true,
      })
      .eq("id", userId);

    if (error) {
      setSaving(false);
      toast.error("Chyba: " + error.message);
      return;
    }

    if (healthConsent) {
      try { await setHealthConsent(true); } catch (err) { console.error(err); }
    }

    // Intake + first measurement are non-fatal: the profile is already saved.
    const ageNum = parseNumber(age);
    const heightNum = parseNumber(height);
    const weightNum = parseNumber(weight);
    const { error: intakeError } = await from("client_intake").upsert(
      {
        client_id: userId,
        age: ageNum !== null && ageNum > 0 && ageNum < 150 ? Math.round(ageNum) : null,
        gender,
        height_cm: heightNum !== null && heightNum > 0 ? heightNum : null,
        experience,
        injuries: healthConsent ? injuries : [],
        injury_detail: healthConsent ? injuryDetail.trim() : "",
        current_activity: currentActivity,
        goals,
        goal_detail: goalDetail.trim(),
        preferred_days: preferredDays,
        preferred_time: preferredTime,
      },
      { onConflict: "client_id" },
    );
    let progressError: unknown = null;
    if (weightNum !== null && weightNum > 0) {
      ({ error: progressError } = await from("progress_entries").insert({
        client_id: userId,
        // Local date; the column default (current_date) is the server's UTC date.
        logged_at: format(new Date(), "yyyy-MM-dd"),
        weight: weightNum,
        notes: "Vstupní měření",
      }));
    }
    setSaving(false);
    if (intakeError || progressError) {
      console.error(intakeError ?? progressError);
      toast.warning("Profil je uložený, ale některé údaje z dotazníku se nepodařilo uložit.");
    }

    toast.success("Profil vytvořen! Vítej v Coach Hub.");
    await queryClient.invalidateQueries({ queryKey: ["current-profile"] });
    navigate("/klient");
  };

  return (
    <div className="min-h-screen bg-background flex items-center justify-center p-4 pt-[max(1rem,env(safe-area-inset-top))]">
      <div className="w-full max-w-xl">
        {/* Progress */}
        <div className="flex items-center justify-center gap-2 mb-8">
          {STEPS.map((s, i) => (
            <div key={i} className="flex items-center gap-2">
              <div className={`flex items-center justify-center h-9 w-9 rounded-full text-sm font-semibold transition-colors ${
                i <= step ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"
              }`}>
                {i < step ? <CheckCircle2 className="h-4 w-4" /> : i + 1}
              </div>
              {i < STEPS.length - 1 && (
                <div className={`w-8 h-0.5 ${i < step ? "bg-primary" : "bg-border"}`} />
              )}
            </div>
          ))}
        </div>

        <div className="rounded-2xl bg-card shadow-card p-8">
          <div className="flex items-center gap-3 mb-6">
            {(() => { const Icon = STEPS[step].icon; return <Icon className="h-6 w-6 text-primary" />; })()}
            <h1 className="text-xl font-bold text-foreground">{STEPS[step].label}</h1>
          </div>

          {/* Step 1: About you */}
          {step === 0 && (
            <div className="space-y-4">
              <div className="grid gap-1.5">
                <Label>Celé jméno *</Label>
                <Input value={fullName} onChange={e => setFullName(e.target.value)} placeholder="Jana Nová" maxLength={100} />
              </div>

              <div className="space-y-2">
                <Label className="text-sm">Avatar</Label>
                <AvatarEditor
                  name={fullName}
                  value={{ style: avatarStyle, symbol: avatarSymbol, photo: profilePhoto }}
                  onChange={next => { setAvatarStyle(next.style); setAvatarSymbol(next.symbol); setProfilePhoto(next.photo); }}
                />
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div className="grid gap-1.5">
                  <Label>Věk</Label>
                  <Input type="number" min={10} max={99} value={age} onChange={e => setAge(e.target.value)} placeholder="30" />
                </div>
                <div className="grid gap-1.5">
                  <Label>Pohlaví</Label>
                  <Select value={gender} onValueChange={setGender}>
                    <SelectTrigger><SelectValue placeholder="Vyber..." /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="male">Muž</SelectItem>
                      <SelectItem value="female">Žena</SelectItem>
                      <SelectItem value="other">Jiné</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="grid gap-1.5">
                  <Label>Telefon</Label>
                  <Input value={phone} onChange={e => setPhone(e.target.value)} placeholder="+420 ..." maxLength={20} />
                </div>
              </div>

              <label className="flex items-start gap-2 text-sm">
                <Checkbox checked={ageConfirmed} onCheckedChange={v => setAgeConfirmed(v === true)} className="mt-0.5" />
                <span>Je mi alespoň 15 let <span className="text-muted-foreground">(mladší klienti jen se souhlasem rodiče, domluvte se s trenérem)</span></span>
              </label>
            </div>
          )}

          {/* Step 2: Current state */}
          {step === 1 && (
            <div className="space-y-5">
              <div className="grid grid-cols-2 gap-3">
                <div className="grid gap-1.5">
                  <Label>Váha (kg)</Label>
                  <Input type="number" min={30} max={300} value={weight} onChange={e => setWeight(e.target.value)} placeholder="75" />
                </div>
                <div className="grid gap-1.5">
                  <Label>Výška (cm)</Label>
                  <Input type="number" min={100} max={250} value={height} onChange={e => setHeight(e.target.value)} placeholder="175" />
                </div>
              </div>

              <div className="grid gap-2">
                <Label>Tvoje zkušenosti s cvičením *</Label>
                <RadioGroup value={experience} onValueChange={setExperience} className="space-y-2">
                  {experienceOptions.map(opt => (
                    <label key={opt.value} className="flex items-center gap-3 rounded-lg border border-border p-3 cursor-pointer hover:bg-subtle transition-colors">
                      <RadioGroupItem value={opt.value} />
                      <span className="text-sm text-foreground">{opt.label}</span>
                    </label>
                  ))}
                </RadioGroup>
              </div>

              <div className="grid gap-2">
                <Label>Současná pohybová aktivita</Label>
                <Select value={currentActivity} onValueChange={setCurrentActivity}>
                  <SelectTrigger><SelectValue placeholder="Vyber..." /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Žádná</SelectItem>
                    <SelectItem value="1-2">1–2× týdně</SelectItem>
                    <SelectItem value="3-4">3–4× týdně</SelectItem>
                    <SelectItem value="5+">5× a více týdně</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="grid gap-2">
                <Label>Zranění / omezení</Label>
                <label className="flex items-start gap-2 rounded-md bg-muted p-2.5 text-xs">
                  <Checkbox checked={healthConsent} onCheckedChange={v => setHealthConsentChecked(v === true)} className="mt-0.5" />
                  <span>
                    Souhlasím, aby můj trenér zpracovával údaje o mých zraněních a omezeních za účelem přípravy tréninku.
                    <span className="block text-muted-foreground">Nepovinné. Souhlas můžete kdykoli odvolat v Nastavení, údaje pak smažeme.</span>
                  </span>
                </label>
                <div className={`flex flex-wrap gap-2 ${healthConsent ? "" : "pointer-events-none opacity-40"}`} aria-disabled={!healthConsent}>
                  {injuryOptions.map(i => (
                    <button
                      key={i}
                      type="button"
                      onClick={() => toggleInjury(i)}
                      className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors ${
                        injuries.includes(i)
                          ? i === "Žádná zranění"
                            ? "bg-success/10 border-success/30 text-success"
                            : "bg-destructive/10 border-destructive/30 text-destructive"
                          : "bg-muted border-border text-muted-foreground hover:bg-accent"
                      }`}
                    >
                      {i}
                    </button>
                  ))}
                </div>
                {injuries.some(i => i !== "Žádná zranění") && injuries.length > 0 && !injuries.includes("Žádná zranění") && (
                  <Textarea
                    value={injuryDetail} onChange={e => setInjuryDetail(e.target.value)}
                    placeholder="Popiš svá zranění podrobněji..."
                    className="min-h-[60px] mt-1" maxLength={300}
                  />
                )}
              </div>
            </div>
          )}

          {/* Step 3: Goals */}
          {step === 2 && (
            <div className="space-y-5">
              <div className="grid gap-2">
                <Label>Jaké jsou tvé cíle? * (vyber alespoň 1)</Label>
                <div className="flex flex-wrap gap-2">
                  {goalOptions.map(g => (
                    <button
                      key={g}
                      type="button"
                      onClick={() => toggleGoal(g)}
                      className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors ${
                        goals.includes(g)
                          ? "bg-primary/10 border-primary/30 text-primary"
                          : "bg-muted border-border text-muted-foreground hover:bg-accent"
                      }`}
                    >
                      {g}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid gap-1.5">
                <Label>Upřesni své cíle (nepovinné)</Label>
                <Textarea
                  value={goalDetail} onChange={e => setGoalDetail(e.target.value)}
                  placeholder="Např. chci zhubnout 10 kg do léta, připravuji se na maraton..."
                  className="min-h-[80px]" maxLength={500}
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="grid gap-1.5">
                  <Label>Kolikrát týdně chceš cvičit?</Label>
                  <Select value={preferredDays} onValueChange={setPreferredDays}>
                    <SelectTrigger><SelectValue placeholder="Vyber..." /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="1-2">1–2×</SelectItem>
                      <SelectItem value="3">3×</SelectItem>
                      <SelectItem value="4">4×</SelectItem>
                      <SelectItem value="5+">5× a více</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="grid gap-1.5">
                  <Label>Preferovaný čas</Label>
                  <Select value={preferredTime} onValueChange={setPreferredTime}>
                    <SelectTrigger><SelectValue placeholder="Vyber..." /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="morning">Ráno (6–10)</SelectItem>
                      <SelectItem value="midday">Dopoledne (10–13)</SelectItem>
                      <SelectItem value="afternoon">Odpoledne (13–17)</SelectItem>
                      <SelectItem value="evening">Večer (17–21)</SelectItem>
                      <SelectItem value="flexible">Flexibilní</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </div>
          )}

          {/* Step 4: Summary */}
          {step === 3 && (
            <div className="space-y-4">
              <p className="text-sm text-muted-foreground">Zkontroluj si údaje. Vše můžeš později změnit v Nastavení.</p>
              <div className="rounded-lg bg-subtle p-4 space-y-3 text-sm">
                {avatarStyle === "crest" ? <CrestBadge name={fullName} symbol={avatarSymbol} size={48} /> : <PlateBadge name={fullName} photoUrl={profilePhoto} size={48} />}
                <div><span className="font-medium text-foreground">Jméno:</span> <span className="text-muted-foreground">{fullName}</span></div>
                {age && <div><span className="font-medium text-foreground">Věk:</span> <span className="text-muted-foreground">{age} let</span></div>}
                {weight && <div><span className="font-medium text-foreground">Váha:</span> <span className="text-muted-foreground">{weight} kg</span></div>}
                {height && <div><span className="font-medium text-foreground">Výška:</span> <span className="text-muted-foreground">{height} cm</span></div>}
                <div><span className="font-medium text-foreground">Zkušenosti:</span> <span className="text-muted-foreground">{experienceOptions.find(e => e.value === experience)?.label}</span></div>
                {healthConsent && injuries.length > 0 && (
                  <div><span className="font-medium text-foreground">Zranění:</span> <span className="text-muted-foreground">{injuries.join(", ")}</span></div>
                )}
                <div><span className="font-medium text-foreground">Cíle:</span> <span className="text-muted-foreground">{goals.join(", ")}</span></div>
                {preferredDays && <div><span className="font-medium text-foreground">Tréninky týdně:</span> <span className="text-muted-foreground">{preferredDays}×</span></div>}
              </div>
            </div>
          )}

          {/* Navigation */}
          <div className="flex items-center justify-between mt-8">
            {step > 0 ? (
              <Button variant="outline" onClick={() => setStep(s => s - 1)} className="gap-1.5">
                <ArrowLeft className="h-3.5 w-3.5" /> Zpět
              </Button>
            ) : <div />}
            {step < 3 ? (
              <Button onClick={() => setStep(s => s + 1)} disabled={!canProceed()} className="gap-1.5">
                Další <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            ) : (
              <Button onClick={handleFinish} disabled={saving} className="gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5" /> {saving ? "Ukládám..." : "Dokončit a začít"}
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
