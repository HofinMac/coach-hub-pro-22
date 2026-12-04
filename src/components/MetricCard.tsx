import { cn } from "@/lib/utils";
import { Link } from "react-router-dom";
import { type LucideIcon } from "lucide-react";

interface MetricCardProps {
  label: string;
  value: string | number;
  change?: string;
  changeType?: 'positive' | 'negative' | 'neutral';
  icon?: LucideIcon;
  to?: string;
  /** 0–100: shows a thin progress bar under the value. */
  progress?: number;
}

export function MetricCard({ label, value, change, changeType = 'neutral', icon: Icon, to, progress }: MetricCardProps) {
  const content = (
    <div className={cn(
      "relative h-full rounded-lg p-4 sm:p-5 bg-card shadow-card transition-colors dark:border dark:border-border",
      to && "hover:bg-accent/50 cursor-pointer"
    )}>
      {Icon && <Icon className="absolute right-4 top-4 h-4 w-4 text-muted-foreground" />}
      <p className="font-mono text-2xl sm:text-3xl font-bold tracking-tight tabular-nums text-foreground">{value}</p>
      <p className="label-caps mt-1 text-xs sm:text-sm text-muted-foreground truncate pr-5">{label}</p>
      {change && (
        <p className={cn(
          "mt-1 text-[11px] sm:text-xs font-medium leading-tight",
          changeType === 'positive' && "text-success",
          changeType === 'negative' && "text-destructive",
          changeType === 'neutral' && "text-muted-foreground",
        )}>
          {change}
        </p>
      )}
      {progress !== undefined && (
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted dark:rounded-none">
          <div className="h-full rounded-full bg-primary dark:rounded-none" style={{ width: `${Math.max(0, Math.min(100, progress))}%` }} />
        </div>
      )}
    </div>
  );

  if (to) {
    return <Link to={to} className="block h-full">{content}</Link>;
  }
  return content;
}
