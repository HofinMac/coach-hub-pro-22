/** Symbols for the crest avatar and medals: 24×24 stroke paths. Keys match the DB check. */
export const AVATAR_SYMBOLS = {
  dumbbell: { label: "Činka", path: "M6 7v10M18 7v10M3 10v4M21 10v4M6 12h12" },
  kettlebell: { label: "Kettlebell", path: "M9 8a3 3 0 0 1 6 0M8 10h8l1 9H7zM12 12.7a1.8 1.8 0 1 0 0 3.6 1.8 1.8 0 0 0 0-3.6z" },
  plate: { label: "Kotouč", path: "M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM12 10a2 2 0 1 0 0 4 2 2 0 0 0 0-4z" },
  bolt: { label: "Blesk", path: "M13 3L5 14h6l-1 7 8-11h-6z" },
  heart: { label: "Srdce", path: "M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.5-7 10-7 10z" },
  run: { label: "Běh", path: "M14 2.7a1.8 1.8 0 1 0 0 3.6 1.8 1.8 0 0 0 0-3.6zM8 21l3-6 3 2v5M6 12l3-4 4 1 2 3 3 1M11 15l-1-5" },
  trophy: { label: "Pohár", path: "M8 4h8l-1 6a3 3 0 0 1-6 0zM12 13v5M8 21h8M8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4" },
  mountain: { label: "Hora", path: "M3 20l6-10 4 6 3-4 5 8zM9 10l1.5-2.5L12 10" },
  flame: { label: "Plamen", path: "M12 21a6 6 0 0 0 6-6c0-4-3-6-4-10-1 3-3 4-4 6-1-1-1.5-2-1.5-3C6.5 10 6 12.5 6 15a6 6 0 0 0 6 6z" },
  bike: { label: "Kolo", path: "M5.5 13a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7zM18.5 13a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7zM5.5 16.5L9 9h6l3.5 7.5M9 9l3 7.5 3-7.5M8 6h3" },
} as const;

export type AvatarSymbol = keyof typeof AVATAR_SYMBOLS;
export const isAvatarSymbol = (v: unknown): v is AvatarSymbol =>
  typeof v === "string" && v in AVATAR_SYMBOLS;

export function initialsOf(name: string | null | undefined) {
  const parts = (name ?? "").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "?";
  const first = parts[0][0] ?? "";
  const last = parts.length > 1 ? parts[parts.length - 1][0] : (parts[0][1] ?? "");
  return (first + last).toUpperCase();
}

/** Stable 0–3 colour slot per person, so everyone keeps their colour. */
export function colorSlot(seed: string | null | undefined) {
  let h = 0;
  for (const ch of seed ?? "") h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return h % 4;
}
