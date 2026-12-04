import { useEffect, useRef, useState } from "react";
import { Camera, Check, Loader2, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { ImageCropDialog } from "@/components/ImageCropDialog";
import { cn } from "@/lib/utils";
import { useResolvedTheme } from "@/lib/theme";
import { composeOnBackground, cutOutPerson, PHOTO_BACKGROUNDS, type PhotoBackgroundId } from "@/lib/photo-background";
import { CrestBadge, PlateBadge } from "./Badges";
import { AVATAR_SYMBOLS, type AvatarSymbol } from "./symbols";

export interface AvatarChoice {
  style: "plate" | "crest";
  symbol: AvatarSymbol;
  /** Photo shown in the plate: an uploaded URL, a new data: URL, or null. */
  photo: string | null;
}

const MAX_BYTES = 5 * 1024 * 1024;

/** Settings block for choosing the avatar: plate (initials or photo) or crest with a symbol. */
export function AvatarEditor({ name, value, onChange }: {
  name: string;
  value: AvatarChoice;
  onChange: (next: AvatarChoice) => void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const [cropSrc, setCropSrc] = useState<string | null>(null);
  const [bgSrc, setBgSrc] = useState<string | null>(null);

  const pickFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!file.type.startsWith("image/")) return toast.error("Nahrajte prosím obrázek");
    if (file.size > MAX_BYTES) return toast.error("Maximální velikost je 5 MB");
    const reader = new FileReader();
    reader.onload = () => setCropSrc(reader.result as string);
    reader.readAsDataURL(file);
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-4">
        {value.style === "crest"
          ? <CrestBadge name={name} symbol={value.symbol} size={96} />
          : <PlateBadge name={name} photoUrl={value.photo} size={96} />}
        <div className="grid grid-cols-2 gap-2 flex-1 max-w-xs">
          {(["plate", "crest"] as const).map(style => (
            <button
              key={style}
              type="button"
              aria-pressed={value.style === style}
              onClick={() => onChange({ ...value, style })}
              className={cn(
                "flex flex-col items-center gap-1 rounded-lg border p-2 text-xs font-semibold transition-colors",
                value.style === style ? "border-primary bg-primary/10 text-primary" : "border-border bg-card text-muted-foreground hover:bg-accent",
              )}
            >
              {style === "plate" ? <PlateBadge name={name} photoUrl={value.photo} size={40} /> : <CrestBadge name={name} symbol={value.symbol} size={40} />}
              {style === "plate" ? "Kotouč" : "Klubový erb"}
            </button>
          ))}
        </div>
      </div>

      {value.style === "plate" ? (
        <div className="space-y-2">
          <p className="text-xs text-muted-foreground">
            Bez fotky jsou na kotouči vaše iniciály. Z fotky umíme odstranit pozadí a dát vás na jednotné pozadí.
          </p>
          <div className="flex flex-wrap gap-1.5">
            <Button type="button" variant="outline" size="sm" onClick={() => fileRef.current?.click()}>
              <Upload className="h-3.5 w-3.5 mr-1" /> {value.photo ? "Jiná fotka" : "Nahrát fotku"}
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={() => cameraRef.current?.click()}>
              <Camera className="h-3.5 w-3.5 mr-1" /> Vyfotit
            </Button>
            {value.photo && (
              <Button type="button" variant="ghost" size="sm" onClick={() => onChange({ ...value, photo: null })}>
                <Trash2 className="h-3.5 w-3.5 mr-1" /> Odebrat fotku
              </Button>
            )}
          </div>
          <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={pickFile} />
          <input ref={cameraRef} type="file" accept="image/*" capture="user" className="hidden" onChange={pickFile} />
        </div>
      ) : (
        <div className="space-y-2">
          <p className="text-xs text-muted-foreground">Vyberte symbol do erbu</p>
          <div className="grid grid-cols-5 gap-2 max-w-sm">
            {(Object.keys(AVATAR_SYMBOLS) as AvatarSymbol[]).map(symbol => (
              <button
                key={symbol}
                type="button"
                title={AVATAR_SYMBOLS[symbol].label}
                aria-label={AVATAR_SYMBOLS[symbol].label}
                aria-pressed={value.symbol === symbol}
                onClick={() => onChange({ ...value, symbol })}
                className={cn(
                  "flex aspect-square items-center justify-center rounded-lg border transition-colors",
                  value.symbol === symbol ? "border-primary bg-primary/10 text-primary" : "border-border bg-card text-muted-foreground hover:bg-accent",
                )}
              >
                <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
                  <path d={AVATAR_SYMBOLS[symbol].path} />
                </svg>
              </button>
            ))}
          </div>
        </div>
      )}

      <ImageCropDialog
        open={!!cropSrc}
        onOpenChange={open => { if (!open) setCropSrc(null); }}
        imageSrc={cropSrc ?? ""}
        onCropComplete={cropped => { setCropSrc(null); setBgSrc(cropped); }}
        aspect={1}
        cropShape="round"
        title="Upravit profilovou fotku"
      />
      <PhotoBackgroundDialog
        name={name}
        src={bgSrc}
        onClose={() => setBgSrc(null)}
        onDone={photo => { setBgSrc(null); onChange({ ...value, style: "plate", photo }); }}
      />
    </div>
  );
}

function PhotoBackgroundDialog({ name, src, onClose, onDone }: {
  name: string;
  src: string | null;
  onClose: () => void;
  onDone: (photo: string) => void;
}) {
  const iron = useResolvedTheme() === "iron";
  const [person, setPerson] = useState<HTMLCanvasElement | null>(null);
  const [status, setStatus] = useState<"working" | "ready" | "failed">("working");
  const [removeBg, setRemoveBg] = useState(true);
  const [bg, setBg] = useState<PhotoBackgroundId>(iron ? "graphite" : "sand");
  const [preview, setPreview] = useState<string | null>(null);

  useEffect(() => {
    if (!src) return;
    let cancelled = false;
    setStatus("working");
    setPerson(null);
    setRemoveBg(true);
    cutOutPerson(src)
      .then(p => { if (!cancelled) { setPerson(p); setStatus("ready"); } })
      .catch(err => {
        console.warn("Background removal failed", err);
        if (!cancelled) { setStatus("failed"); setRemoveBg(false); }
      });
    return () => { cancelled = true; };
  }, [src]);

  useEffect(() => {
    if (!src) return setPreview(null);
    setPreview(removeBg && person ? composeOnBackground(person, bg) : src);
  }, [src, person, removeBg, bg]);

  // Studio backgrounds first in Studio, Iron ones first in Iron.
  const backgrounds = [...PHOTO_BACKGROUNDS].sort((a, b) =>
    Number(a.look !== (iron ? "iron" : "studio")) - Number(b.look !== (iron ? "iron" : "studio")));

  return (
    <Dialog open={!!src} onOpenChange={open => { if (!open) onClose(); }}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Pozadí fotky</DialogTitle>
          <DialogDescription>Pozadí odstraníme přímo v telefonu, fotka se nikam neposílá.</DialogDescription>
        </DialogHeader>

        <div className="flex justify-center py-2">
          {status === "working" && removeBg ? (
            <div className="flex h-[140px] flex-col items-center justify-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-6 w-6 animate-spin" /> Odstraňuji pozadí…
            </div>
          ) : (
            <PlateBadge name={name} photoUrl={preview} size={140} />
          )}
        </div>

        {status === "failed" && (
          <p className="text-xs text-destructive text-center">
            Pozadí se nepodařilo odstranit (třeba bez internetu nebo bez postavy na fotce). Můžete použít fotku tak, jak je.
          </p>
        )}

        <label className="flex items-center justify-between rounded-lg border border-border p-3 text-sm">
          Odstranit pozadí
          <Switch checked={removeBg} disabled={status === "failed"} onCheckedChange={setRemoveBg} />
        </label>

        {removeBg && status !== "failed" && (
          <div className="grid grid-cols-6 gap-2">
            {backgrounds.map(b => (
              <button
                key={b.id}
                type="button"
                title={b.label}
                aria-label={b.label}
                aria-pressed={bg === b.id}
                onClick={() => setBg(b.id)}
                className={cn("relative aspect-square rounded-md border border-border", bg === b.id && "ring-2 ring-primary ring-offset-2 ring-offset-background")}
                style={{ background: b.css }}
              >
                {bg === b.id && <Check className="absolute inset-0 m-auto h-4 w-4 text-white mix-blend-difference" />}
              </button>
            ))}
          </div>
        )}

        <DialogFooter>
          <Button type="button" variant="ghost" onClick={onClose}>Zrušit</Button>
          <Button type="button" disabled={!preview || (removeBg && status === "working")} onClick={() => preview && onDone(preview)}>
            Použít fotku
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
