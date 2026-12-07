import * as React from "react";
import { cn } from "@/lib/cn";

type Tone = "info" | "success" | "warning" | "danger" | "primary";

const tones: Record<Tone, string> = {
  info: "border-info/20 bg-info-soft text-info",
  success: "border-success/20 bg-success-soft text-success",
  warning: "border-warning/20 bg-warning-soft text-warning",
  danger: "border-danger/20 bg-danger-soft text-danger",
  primary: "border-primary/20 bg-primary-soft text-primary",
};

interface NoticeProps {
  tone?: Tone;
  icon?: React.ReactNode;
  title?: React.ReactNode;
  children?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}

/** A coloured message strip, e.g. "3 reviews are waiting for a reply". */
export function Notice({ tone = "info", icon, title, children, action, className }: NoticeProps) {
  return (
    <div
      className={cn(
        "flex flex-col gap-3 rounded-card border px-4 py-3 sm:flex-row sm:items-center",
        tones[tone],
        className
      )}
    >
      <div className="flex min-w-0 flex-1 items-start gap-3">
        {icon && <span className="mt-0.5 shrink-0 [&_svg]:size-5">{icon}</span>}
        <div className="min-w-0 flex-1">
          {title && <p className="text-sm font-semibold">{title}</p>}
          {children && <div className="text-sm text-ink-muted">{children}</div>}
        </div>
      </div>
      {action && <div className="shrink-0 pl-8 sm:pl-0">{action}</div>}
    </div>
  );
}
