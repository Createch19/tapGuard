import * as React from "react";
import { cn } from "@/lib/cn";

type Tone = "neutral" | "success" | "warning" | "danger";

interface StatCardProps {
  label: React.ReactNode;
  value: React.ReactNode;
  /** Short line under the value, e.g. "+9 this month". */
  hint?: React.ReactNode;
  hintTone?: Tone;
  icon?: React.ReactNode;
  className?: string;
}

const hintColors: Record<Tone, string> = {
  neutral: "text-ink-muted",
  success: "text-success",
  warning: "text-warning",
  danger: "text-danger",
};

/** One key number. Use 3–4 in a row: <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">. */
export function StatCard({ label, value, hint, hintTone = "neutral", icon, className }: StatCardProps) {
  return (
    <div className={cn("rounded-card border border-line bg-surface p-5 shadow-card", className)}>
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm text-ink-muted">{label}</p>
        {icon && <span className="text-ink-subtle [&_svg]:size-4">{icon}</span>}
      </div>
      <p className="mt-2 text-2xl font-semibold tracking-tight text-ink">{value}</p>
      {hint && <p className={cn("mt-1 text-xs", hintColors[hintTone])}>{hint}</p>}
    </div>
  );
}
