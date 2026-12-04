import { CrestBadge, PlateBadge } from "./Badges";
import { isAvatarSymbol } from "./symbols";

export interface AvatarProfile {
  full_name?: string | null;
  profile_photo_url?: string | null;
  avatar_style?: string | null;
  avatar_symbol?: string | null;
}

/** A person's avatar: their crest if they chose one, otherwise the plate (with photo if any). */
export function UserAvatar({ profile, name, size = 40, className }: {
  profile?: AvatarProfile | null;
  /** Fallback name when there is no profile (e.g. a client outside the app). */
  name?: string | null;
  size?: number;
  className?: string;
}) {
  const fullName = profile?.full_name ?? name ?? null;
  if (profile?.avatar_style === "crest") {
    const symbol = isAvatarSymbol(profile.avatar_symbol) ? profile.avatar_symbol : "dumbbell";
    return <CrestBadge name={fullName} symbol={symbol} size={size} className={className} />;
  }
  return <PlateBadge name={fullName} photoUrl={profile?.profile_photo_url || null} size={size} className={className} />;
}
