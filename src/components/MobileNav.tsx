import { useState } from "react";
import { NavLink } from "react-router-dom";
import { LogOut, MoreHorizontal, Pencil, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { useResolvedTheme } from "@/lib/theme";

export interface MobileNavItem {
  to: string;
  icon: LucideIcon;
  label: string;
}

/**
 * Phone navigation shared by the coach and client layouts.
 * Studio: floating dark pill, the active tab is a lime pill with its label.
 * Iron: flat bar, condensed uppercase labels, orange marker on the active tab.
 */
export function MobileNav({ items, overflow, rootPath, onLogout, onEditTabs }: {
  items: MobileNavItem[];
  overflow: MobileNavItem[];
  /** Route that should only be active on an exact match (e.g. "/klient"). */
  rootPath?: string;
  onLogout: () => void;
  onEditTabs: () => void;
}) {
  const iron = useResolvedTheme() === "iron";
  const [moreOpen, setMoreOpen] = useState(false);

  const moreButton = (
    <button
      type="button"
      onClick={() => setMoreOpen(open => !open)}
      aria-expanded={moreOpen}
      aria-label="Více"
      className={cn(
        "flex items-center justify-center transition-colors",
        iron
          ? cn("flex-col gap-0.5 min-w-[3rem] py-1 font-display text-[11px] uppercase tracking-wider", moreOpen ? "text-primary" : "text-muted-foreground")
          : cn("h-11 w-11 rounded-full", moreOpen ? "bg-highlight text-highlight-foreground" : "text-[#8FA09B]"),
      )}
    >
      <MoreHorizontal className="h-5 w-5" />
      {iron && <span>Více</span>}
    </button>
  );

  return (
    <>
      {moreOpen && (
        <div className="fixed inset-0 z-40" onClick={() => setMoreOpen(false)}>
          <div
            className={cn(
              "absolute left-0 right-0 bg-card border border-border shadow-elevated p-3 animate-in slide-in-from-bottom-4",
              iron ? "bottom-16 rounded-t-md border-x-0 border-b-0" : "bottom-24 mx-3 rounded-[1.5rem]",
            )}
            onClick={e => e.stopPropagation()}
          >
            <div className="grid grid-cols-4 gap-1">
              {overflow.map(item => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.to === rootPath}
                  onClick={() => setMoreOpen(false)}
                  className={({ isActive }) => cn(
                    "flex flex-col items-center gap-1 rounded-lg py-3 text-[11px] font-medium transition-colors",
                    isActive ? "text-primary bg-primary/10" : "text-muted-foreground",
                  )}
                >
                  <item.icon className="h-5 w-5" />
                  <span>{item.label}</span>
                </NavLink>
              ))}
              <button type="button" onClick={() => { setMoreOpen(false); onLogout(); }}
                className="flex flex-col items-center gap-1 rounded-lg py-3 text-[11px] font-medium text-muted-foreground">
                <LogOut className="h-5 w-5" />
                <span>Odhlásit</span>
              </button>
              <button type="button" onClick={() => { setMoreOpen(false); onEditTabs(); }}
                className="flex flex-col items-center gap-1 rounded-lg py-3 text-[11px] font-medium text-muted-foreground">
                <Pencil className="h-5 w-5" />
                <span>Upravit</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {iron ? (
        <nav className="fixed bottom-0 left-0 right-0 z-30 bg-[#0E0F10]/95 backdrop-blur-sm border-t border-border safe-bottom">
          <div className="flex items-center justify-around h-16 px-1">
            {items.map(item => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === rootPath}
                className={({ isActive }) => cn(
                  "relative flex flex-col items-center gap-0.5 min-w-[3rem] py-1 font-display text-[11px] uppercase tracking-wider transition-colors",
                  isActive ? "text-primary before:absolute before:-top-[9px] before:h-[3px] before:w-6 before:rounded-b-sm before:bg-primary" : "text-muted-foreground",
                )}
              >
                <item.icon className="h-5 w-5" />
                <span>{item.label}</span>
              </NavLink>
            ))}
            {moreButton}
          </div>
        </nav>
      ) : (
        <nav className="fixed bottom-0 left-0 right-0 z-30 px-3 pb-3 safe-bottom pointer-events-none">
          <div className="pointer-events-auto mx-auto flex h-16 max-w-md items-center justify-between rounded-full bg-[#13201D] px-2.5 shadow-elevated">
            {items.map(item => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === rootPath}
                aria-label={item.label}
                className={({ isActive }) => cn(
                  "flex h-11 items-center justify-center gap-1.5 rounded-full text-[13px] font-bold transition-all",
                  isActive ? "bg-highlight px-4 text-highlight-foreground" : "w-11 text-[#8FA09B]",
                )}
              >
                {({ isActive }) => (
                  <>
                    <item.icon className="h-5 w-5 shrink-0" />
                    {isActive && <span>{item.label}</span>}
                  </>
                )}
              </NavLink>
            ))}
            {moreButton}
          </div>
        </nav>
      )}
    </>
  );
}

/** Bottom padding for page content so the last row isn't hidden behind the nav. */
export function useMobileNavPadding() {
  return useResolvedTheme() === "iron" ? "pb-20" : "pb-28";
}
