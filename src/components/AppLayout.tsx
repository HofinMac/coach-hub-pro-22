import { cn } from "@/lib/utils";
import { Logo } from "@/components/Logo";
import { NavLink, useNavigate } from "react-router-dom";
import {
  LayoutDashboard, Users, Dumbbell, Calendar, MessageSquare, CreditCard,
  Settings, ChevronLeft, LogOut, Shield, MapPin, Gift, MoreHorizontal, Timer, Pencil,
} from "lucide-react";
import { useState, useEffect } from "react";
import { useIsMobile } from "@/hooks/use-mobile";
import { useTabOrder } from "@/hooks/use-tab-order";
import { supabase } from "@/integrations/supabase/client";
import { detachPushBeforeSignOut } from "@/lib/push";
import { toast } from "@/hooks/use-toast";
import TabOrderDialog from "@/components/TabOrderDialog";
import { MobileNav, useMobileNavPadding } from "@/components/MobileNav";

const navItems = [
  { to: "/dashboard", icon: LayoutDashboard, label: "Přehled" },
  { to: "/clients", icon: Users, label: "Klienti" },
  { to: "/calendar", icon: Calendar, label: "Kalendář" },
  { to: "/training", icon: Dumbbell, label: "Trénink" },
  { to: "/messages", icon: MessageSquare, label: "Zprávy" },
  { to: "/gyms", icon: MapPin, label: "Posilovny" },
  { to: "/timer", icon: Timer, label: "Časovač" },
  { to: "/payments", icon: CreditCard, label: "Platby" },
  { to: "/benefits", icon: Gift, label: "Benefity" },
];

const adminItem = { to: "/admin", icon: Shield, label: "Admin" };
const settingsItem = { to: "/settings", icon: Settings, label: "Nastavení" };

export default function AppLayout({ children }: { children: React.ReactNode }) {
  const [collapsed, setCollapsed] = useState(false);
  const navPadding = useMobileNavPadding();
  const [editTabsOpen, setEditTabsOpen] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const isMobile = useIsMobile();
  const navigate = useNavigate();

  useEffect(() => {
    const checkAdmin = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      const { data } = await supabase.rpc("get_user_role", { _user_id: user.id });
      setIsAdmin(data === "admin");
    };
    checkAdmin();
  }, []);

  const bottomItems = [
    ...(isAdmin ? [adminItem] : []),
    settingsItem,
  ];

  const { mainItems, overflowItems, mainTabs, moveUp, moveDown, addToMain, removeFromMain, resetToDefault } =
    useTabOrder("coach", navItems, 4);

  // Combine overflow nav items + bottom items for the "More" menu
  const mobileOverflowFull = [
    ...overflowItems.map(oi => navItems.find(n => n.to === oi.to)!),
    ...bottomItems,
  ];

  const handleLogout = async () => {
    await detachPushBeforeSignOut();
    const { error } = await supabase.auth.signOut();
    if (error) {
      toast({ title: "Chyba při odhlašování", description: error.message, variant: "destructive" });
    } else {
      navigate("/");
    }
  };

  if (isMobile) {
    return (
      <div className="flex flex-col h-screen bg-background safe-top safe-x">
        <main className={cn("flex-1 overflow-y-auto", navPadding)}>
          {children}
        </main>

        <MobileNav
          items={mainItems.map(item => navItems.find(n => n.to === item.to)!)}
          overflow={mobileOverflowFull}
          onLogout={handleLogout}
          onEditTabs={() => setEditTabsOpen(true)}
        />

        <TabOrderDialog
          open={editTabsOpen}
          onOpenChange={setEditTabsOpen}
          allItems={navItems}
          mainTabs={mainTabs}
          onMoveUp={moveUp}
          onMoveDown={moveDown}
          onAdd={addToMain}
          onRemove={removeFromMain}
          onReset={resetToDefault}
        />
      </div>
    );
  }

  // Desktop sidebar
  return (
    <div className="flex h-screen overflow-hidden bg-background safe-top safe-x">
      <aside
        className={cn(
          "flex flex-col border-r border-border bg-subtle transition-all duration-200",
          collapsed ? "w-20" : "w-72"
        )}
      >
        <div className="flex h-24 items-center justify-between px-5 border-b border-border">
          {!collapsed ? (
            <Logo className="h-20" />
          ) : (
            <Logo variant="icon" className="h-11 w-11 rounded-md" />
          )}
          <button
            onClick={() => setCollapsed(!collapsed)}
            className="p-1.5 rounded-md hover:bg-accent transition-colors text-muted-foreground"
          >
            <ChevronLeft className={cn("h-4 w-4 transition-transform", collapsed && "rotate-180")} />
          </button>
        </div>

        <nav className="flex-1 flex flex-col gap-1 p-2 pt-4">
          {navItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) =>
                cn(
                  "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                  isActive
                    ? "bg-primary/10 text-primary"
                    : "text-muted-foreground hover:bg-accent hover:text-foreground"
                )
              }
            >
              <item.icon className="h-4 w-4 shrink-0" />
              {!collapsed && <span>{item.label}</span>}
            </NavLink>
          ))}
        </nav>

        <div className="flex flex-col gap-1 p-2 border-t border-border">
          {bottomItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) =>
                cn(
                  "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                  isActive
                    ? "bg-primary/10 text-primary"
                    : "text-muted-foreground hover:bg-accent hover:text-foreground"
                )
              }
            >
              <item.icon className="h-4 w-4 shrink-0" />
              {!collapsed && <span>{item.label}</span>}
            </NavLink>
          ))}
          <button onClick={handleLogout} className="flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground hover:bg-accent hover:text-foreground transition-colors">
            <LogOut className="h-4 w-4 shrink-0" />
            {!collapsed && <span>Odhlásit se</span>}
          </button>
        </div>
      </aside>

      <main className="flex-1 overflow-y-auto">
        {children}
      </main>
    </div>
  );
}
