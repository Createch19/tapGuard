"use client";

import * as React from "react";
import { cn } from "@/lib/cn";

export interface TabItem<T extends string = string> {
  id: T;
  label: React.ReactNode;
  icon?: React.ReactNode;
  /** Small count bubble, e.g. unreplied reviews. Hidden when 0 or undefined. */
  count?: number;
}

interface TabsProps<T extends string> {
  items: TabItem<T>[];
  value: T;
  onChange: (id: T) => void;
  className?: string;
  "aria-label"?: string;
}

/** Underlined tab bar. Scrolls sideways on small screens instead of wrapping. */
export function Tabs<T extends string>({ items, value, onChange, className, ...rest }: TabsProps<T>) {
  return (
    <div
      role="tablist"
      aria-label={rest["aria-label"]}
      className={cn("-mb-px flex gap-1 overflow-x-auto border-b border-line [scrollbar-width:none]", className)}
    >
      {items.map((item) => {
        const active = item.id === value;
        return (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(item.id)}
            className={cn(
              "inline-flex shrink-0 items-center gap-2 border-b-2 px-3 py-2.5 text-sm font-medium transition-colors [&_svg]:size-4",
              active
                ? "border-primary text-primary"
                : "border-transparent text-ink-muted hover:border-line-strong hover:text-ink"
            )}
          >
            {item.icon}
            {item.label}
            {!!item.count && (
              <span
                className={cn(
                  "rounded-full px-1.5 text-xs leading-5",
                  active ? "bg-primary text-white" : "bg-surface-muted text-ink-muted"
                )}
              >
                {item.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

interface SegmentedProps<T extends string> {
  items: { id: T; label: React.ReactNode; count?: number }[];
  value: T;
  onChange: (id: T) => void;
  className?: string;
}

/** Compact pill switcher for filters (All / Unreplied / Replied). */
export function Segmented<T extends string>({ items, value, onChange, className }: SegmentedProps<T>) {
  return (
    <div className={cn("inline-flex rounded-control bg-surface-muted p-1", className)}>
      {items.map((item) => {
        const active = item.id === value;
        return (
          <button
            key={item.id}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(item.id)}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-[6px] px-3 py-1 text-sm font-medium transition-colors",
              active ? "bg-surface text-ink shadow-card" : "text-ink-muted hover:text-ink"
            )}
          >
            {item.label}
            {item.count !== undefined && <span className="text-xs text-ink-subtle">{item.count}</span>}
          </button>
        );
      })}
    </div>
  );
}
