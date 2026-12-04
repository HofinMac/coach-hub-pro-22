import { cn } from "@/lib/utils";
import horizontal from "@/assets/logo-coachhub-horizontal.png";
import horizontalIron from "@/assets/logo-coachhub-horizontal-iron.png";
import icon from "@/assets/logo-coachhub-icon.png";
import iconIron from "@/assets/logo-coachhub-icon-iron.png";

const SOURCES = {
  horizontal: [horizontal, horizontalIron],
  icon: [icon, iconIron],
} as const;

/** Coach Hub logo; the Iron look (dark) gets the light-text, orange version. */
export function Logo({ variant = "horizontal", className }: { variant?: keyof typeof SOURCES; className?: string }) {
  const [studio, iron] = SOURCES[variant];
  return (
    <>
      <img src={studio} alt="Coach Hub" className={cn("min-w-0 object-contain", className, "dark:hidden")} />
      <img src={iron} alt="Coach Hub" className={cn("min-w-0 object-contain", className, "hidden dark:block")} />
    </>
  );
}
