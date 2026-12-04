-- Avatar look (src/components/avatar): every profile shows a weight-plate badge with the
-- initials (or the profile photo in its centre), or a club crest with a chosen symbol.
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS avatar_style text NOT NULL DEFAULT 'plate',
  ADD COLUMN IF NOT EXISTS avatar_symbol text NOT NULL DEFAULT 'dumbbell';

ALTER TABLE public.profiles
  DROP CONSTRAINT IF EXISTS profiles_avatar_style_check,
  ADD CONSTRAINT profiles_avatar_style_check CHECK (avatar_style IN ('plate', 'crest')),
  DROP CONSTRAINT IF EXISTS profiles_avatar_symbol_check,
  ADD CONSTRAINT profiles_avatar_symbol_check CHECK (
    avatar_symbol IN ('dumbbell', 'kettlebell', 'plate', 'bolt', 'heart', 'run', 'trophy', 'mountain', 'flame', 'bike')
  );
