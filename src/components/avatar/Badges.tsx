/**
 * Avatar badges drawn as SVG, one look per theme (Studio / Iron):
 * - PlateBadge: weight plate with the name around the rim and initials or photo in the middle
 * - CrestBadge: club crest with a chosen symbol and initials
 * - MedalBadge: glossy award for challenges
 */
import { useId } from "react";
import { cn } from "@/lib/utils";
import { useResolvedTheme } from "@/lib/theme";
import { AVATAR_SYMBOLS, colorSlot, initialsOf, type AvatarSymbol } from "./symbols";

const STUDIO = {
  rim: ["#13201D", "#0D6E66", "#13201D", "#0D6E66"],
  face: ["#E9E2D3", "#DCEFE9", "#C9F04A", "#F6D9C9"],
  ink: "#13201D",
  ringText: "#FFFFFF",
};
const IRON = {
  rim: ["#3A3D42", "#3A3D42", "#3A3D42", "#3A3D42"],
  face: ["#232427", "#232427", "#232427", "#232427"],
  accent: ["#FF6B1A", "#FFB020", "#ECEBE7", "#FF8A3D"],
};

const displayFont = "var(--font-display)";

interface BadgeProps {
  name: string | null | undefined;
  size?: number;
  className?: string;
}

export function PlateBadge({ name, photoUrl, size = 40, className }: BadgeProps & { photoUrl?: string | null }) {
  const iron = useResolvedTheme() === "iron";
  const id = useId().replace(/:/g, "");
  const slot = colorSlot(name);
  const initials = initialsOf(name);
  const rim = iron ? IRON.rim[slot] : STUDIO.rim[slot];
  const face = iron ? IRON.face[slot] : STUDIO.face[slot];
  const accent = iron ? IRON.accent[slot] : STUDIO.ink;
  // The lettering only reads from about 56 px; smaller plates keep a plain rim.
  const ring = size >= 56;
  const ringLabel = `${(name ?? "").trim().split(/\s+/)[0] || "Coach Hub"} · Coach Hub · `.toUpperCase();
  const faceR = ring ? 40 : 44;

  return (
    <svg width={size} height={size} viewBox="0 0 120 120" role="img" aria-label={name ?? "Avatar"} className={cn("shrink-0", className)}>
      <defs>
        <radialGradient id={`${id}rim`} cx="38%" cy="32%" r="75%">
          <stop offset="0" stopColor={rim} />
          <stop offset="1" stopColor={iron ? "#24262A" : "#0B1513"} />
        </radialGradient>
        <radialGradient id={`${id}shine`} cx="35%" cy="25%" r="70%">
          <stop offset="0" stopColor="#fff" stopOpacity={iron ? 0.12 : 0.35} />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </radialGradient>
        <clipPath id={`${id}clip`}><circle cx="60" cy="60" r={faceR} /></clipPath>
        <path id={`${id}path`} d="M60 60 m-47 0 a47 47 0 1 1 94 0 a47 47 0 1 1 -94 0" />
      </defs>
      <circle cx="60" cy="60" r="58" fill={`url(#${id}rim)`} />
      {ring && (
        <text style={{ fontFamily: displayFont }} fontWeight={800} fontSize="9" fill={iron ? accent : STUDIO.ringText}>
          <textPath href={`#${id}path`} textLength="292" lengthAdjust="spacing">{ringLabel.repeat(2)}</textPath>
        </text>
      )}
      <circle cx="60" cy="60" r={faceR} fill={face} />
      {photoUrl ? (
        <image href={photoUrl} x={60 - faceR} y={60 - faceR} width={faceR * 2} height={faceR * 2}
          preserveAspectRatio="xMidYMid slice" clipPath={`url(#${id}clip)`} />
      ) : (
        <>
          {[0, 1, 2, 3, 4, 5, 6, 7].map(k => {
            const a = (k * Math.PI) / 4;
            return <circle key={k} cx={60 + (faceR - 6) * Math.cos(a)} cy={60 + (faceR - 6) * Math.sin(a)} r="1.4" fill={iron ? "#ECEBE7" : STUDIO.ink} opacity="0.22" />;
          })}
          <text x="60" y="61" textAnchor="middle" dominantBaseline="central" style={{ fontFamily: displayFont }}
            fontWeight={iron ? 800 : 500} fontSize={ring ? 31 : 36} fill={accent}>{initials}</text>
        </>
      )}
      <circle cx="60" cy="60" r={faceR} fill="none" stroke={iron ? "#000" : STUDIO.ink} strokeOpacity="0.18" strokeWidth="1.2" />
      <circle cx="60" cy="60" r="58" fill={`url(#${id}shine)`} />
    </svg>
  );
}

const STUDIO_CREST = [
  { fill: "#13201D", fg: "#FFFFFF", fg2: "#C9F04A" },
  { fill: "#0D6E66", fg: "#FFFFFF", fg2: "#C9F04A" },
  { fill: "#C9F04A", fg: "#13201D", fg2: "#13201D" },
  { fill: "#F6D9C9", fg: "#13201D", fg2: "#0D6E66" },
];
const IRON_CREST = [
  { fill: "#1B1C1E", fg: "#FF6B1A", fg2: "#ECEBE7" },
  { fill: "#FF6B1A", fg: "#121314", fg2: "#121314" },
  { fill: "#2E3034", fg: "#FFB020", fg2: "#ECEBE7" },
  { fill: "#FFB020", fg: "#121314", fg2: "#121314" },
];
const SHIELD_STUDIO = "M60 6 C84 6 104 14 104 14 L104 60 C104 90 80 108 60 114 C40 108 16 90 16 60 L16 14 C16 14 36 6 60 6 Z";
const SHIELD_IRON = "M60 6 L106 22 L106 62 C106 88 86 106 60 114 C34 106 14 88 14 62 L14 22 Z";

export function CrestBadge({ name, symbol, size = 40, className }: BadgeProps & { symbol: AvatarSymbol }) {
  const iron = useResolvedTheme() === "iron";
  const id = useId().replace(/:/g, "");
  const c = (iron ? IRON_CREST : STUDIO_CREST)[colorSlot(name)];
  const shape = iron ? SHIELD_IRON : SHIELD_STUDIO;
  const small = size < 48;

  return (
    <svg width={size} height={size} viewBox="0 0 120 120" role="img" aria-label={name ?? "Avatar"} className={cn("shrink-0", className)}>
      {iron && (
        <defs>
          <pattern id={`${id}hz`} width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect width="4" height="8" fill={c.fg} />
          </pattern>
        </defs>
      )}
      <path d={shape} fill={c.fill} stroke={iron ? "#3A3D42" : "none"} strokeWidth="2" />
      {!small && <path d={shape} fill="none" stroke={c.fg2} strokeOpacity="0.45" strokeWidth="1.3" transform="translate(60 60) scale(.88) translate(-60 -60)" />}
      <g transform={small ? "translate(36 22) scale(2)" : "translate(44 20) scale(1.35)"} fill="none" stroke={c.fg}
        strokeWidth={small ? 1.7 : 1.9} strokeLinecap="round" strokeLinejoin="round">
        <path d={AVATAR_SYMBOLS[symbol].path} />
      </g>
      {!small && (
        <>
          {iron
            ? <rect x="32" y="72" width="56" height="6" fill={`url(#${id}hz)`} />
            : <line x1="38" y1="75" x2="82" y2="75" stroke={c.fg2} strokeWidth="1.6" strokeLinecap="round" />}
          <text x="60" y="97" textAnchor="middle" style={{ fontFamily: displayFont }} fontWeight={iron ? 800 : 500} fontSize="22" fill={c.fg2}>
            {initialsOf(name)}
          </text>
        </>
      )}
    </svg>
  );
}

const MEDAL_STUDIO = [["#1FA396", "#0B4F49", "#FFFFFF"], ["#E4FF8A", "#9DC41A", "#13201D"], ["#2A3B37", "#0C1513", "#FFFFFF"], ["#FFE2D1", "#E8A27F", "#13201D"]];
const MEDAL_IRON = [["#FF8A3D", "#C2410C", "#121314"], ["#FFD166", "#D97706", "#121314"], ["#9CA3AF", "#3F434A", "#121314"], ["#E5E7EB", "#6B7280", "#121314"]];

/** Award for challenges; `locked` shows a muted, not-yet-earned version. */
export function MedalBadge({ symbol, label, tone = 0, locked = false, size = 72, className }: {
  symbol: AvatarSymbol; label?: string; tone?: number; locked?: boolean; size?: number; className?: string;
}) {
  const iron = useResolvedTheme() === "iron";
  const id = useId().replace(/:/g, "");
  const [from, to, fg] = (iron ? MEDAL_IRON : MEDAL_STUDIO)[tone % 4];
  const star = Array.from({ length: 12 }, (_, k) => {
    const a = -Math.PI / 2 + (k * Math.PI) / 6;
    const r = k % 2 ? 50 : 56;
    return `${(60 + r * Math.cos(a)).toFixed(1)},${(60 + r * Math.sin(a)).toFixed(1)}`;
  }).join(" ");

  return (
    <svg width={size} height={size} viewBox="0 0 120 120" role="img" aria-label={label ?? "Medaile"}
      className={cn("shrink-0", locked && "opacity-35 grayscale", className)}>
      <defs>
        <linearGradient id={`${id}g`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor={from} /><stop offset="1" stopColor={to} /></linearGradient>
        <linearGradient id={`${id}h`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fff" stopOpacity=".55" /><stop offset=".5" stopColor="#fff" stopOpacity="0" /></linearGradient>
      </defs>
      <polygon points={star} fill={`url(#${id}g)`} />
      <circle cx="60" cy="60" r="40" fill="none" stroke={fg} strokeOpacity=".35" strokeWidth="1.5" />
      <polygon points={star} fill={`url(#${id}h)`} />
      <g transform={label ? "translate(44 26) scale(1.35)" : "translate(39 39) scale(1.75)"} fill="none" stroke={fg}
        strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
        <path d={AVATAR_SYMBOLS[symbol].path} />
      </g>
      {label && (
        <text x="60" y="88" textAnchor="middle" style={{ fontFamily: displayFont }} fontWeight={800} fontSize={iron ? 19 : 16} letterSpacing="1" fill={fg}>
          {label}
        </text>
      )}
    </svg>
  );
}
