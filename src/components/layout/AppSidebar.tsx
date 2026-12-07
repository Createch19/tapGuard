"use client";

import * as React from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOut } from "next-auth/react";
import { LogOut, Menu, X, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/cn";

export interface NavItem {
  name: string;
  href: string;
  icon: LucideIcon;
  /** Match only the exact path (for the home link). */
  exact?: boolean;
  /** Count bubble, hidden when 0/undefined. */
  count?: number;
}

export interface NavGroup {
  /** Section label; omit for the first, unlabelled group. */
  label?: string;
  items: NavItem[];
}

interface AppSidebarProps {
  theme?: "light" | "dark";
  /** Small line under "TapGenie" in the logo. */
  brandTag: string;
  /** Title shown in the mobile top bar. */
  mobileTitle: string;
  groups: NavGroup[];
  /** Block under the logo (e.g. business + plan). */
  top?: React.ReactNode;
  /** Block above the user footer (e.g. switch to admin). */
  bottom?: React.ReactNode;
  user: { name?: string | null; email: string };
}

const themes = {
  light: {
    aside: "bg-surface border-line",
    brand: "text-ink",
    tag: "text-ink-muted",
    label: "text-ink-subtle",
    item: "text-ink-muted hover:bg-surface-muted hover:text-ink",
    itemActive: "bg-primary-soft text-primary",
    icon: "text-ink-subtle group-hover:text-ink-muted",
    iconActive: "text-primary",
    count: "bg-surface-muted text-ink-muted",
    countActive: "bg-primary text-white",
    footer: "border-line",
    userName: "text-ink",
    userEmail: "text-ink-muted",
    avatar: "bg-primary-soft text-primary",
    signOut: "text-ink-subtle hover:bg-danger-soft hover:text-danger",
    mobileBar: "bg-surface border-line text-ink",
    mobileButton: "text-ink-muted hover:bg-surface-muted",
  },
  dark: {
    aside: "bg-slate-900 border-slate-800",
    brand: "text-white",
    tag: "text-slate-400",
    label: "text-slate-500",
    item: "text-slate-400 hover:bg-slate-800 hover:text-white",
    itemActive: "bg-slate-800 text-white",
    icon: "text-slate-500 group-hover:text-slate-300",
    iconActive: "text-teal-400",
    count: "bg-slate-800 text-slate-300",
    countActive: "bg-teal-500 text-slate-950",
    footer: "border-slate-800",
    userName: "text-white",
    userEmail: "text-slate-400",
    avatar: "bg-slate-800 text-teal-400",
    signOut: "text-slate-500 hover:bg-slate-800 hover:text-rose-400",
    mobileBar: "bg-slate-900 border-slate-800 text-white",
    mobileButton: "text-slate-300 hover:bg-slate-800",
  },
};

function initials(name: string | null | undefined, email: string) {
  const source = (name || email).trim();
  const parts = source.split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] || "") + (parts[1]?.[0] || "")).toUpperCase() || "?";
}

/** Fixed left sidebar (desktop) + top bar with slide-in menu (mobile). Pair with `lg:pl-64` on <main>. */
export default function AppSidebar({ theme = "light", brandTag, mobileTitle, groups, top, bottom, user }: AppSidebarProps) {
  const pathname = usePathname();
  const [open, setOpen] = React.useState(false);
  const t = themes[theme];

  const isActive = (item: NavItem) =>
    item.exact ? pathname === item.href : pathname === item.href || pathname.startsWith(item.href + "/");

  return (
    <>
      {/* Mobile top bar */}
      <div className={cn("sticky top-0 z-40 flex items-center justify-between border-b px-4 py-3 lg:hidden print:hidden", t.mobileBar)}>
        <div className="flex min-w-0 items-center gap-2.5">
          <Image src="/brand/tapgenie-icon.png" alt="" width={28} height={28} className="size-7 object-contain" />
          <span className="truncate text-sm font-semibold">{mobileTitle}</span>
        </div>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-label={open ? "Close menu" : "Open menu"}
          aria-expanded={open}
          className={cn("rounded-control p-2", t.mobileButton)}
        >
          {open ? <X className="size-5" /> : <Menu className="size-5" />}
        </button>
      </div>

      {open && <div className="fixed inset-0 z-40 bg-slate-900/40 lg:hidden" onClick={() => setOpen(false)} />}

      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-50 flex w-64 flex-col border-r transition-transform duration-200 ease-out lg:translate-x-0 print:hidden",
          t.aside,
          open ? "translate-x-0" : "-translate-x-full"
        )}
      >
        {/* Brand */}
        <Link href="/" className="flex items-center gap-2.5 px-5 pb-4 pt-5">
          <Image src="/brand/tapgenie-icon.png" alt="TapGenie" width={32} height={32} className="size-8 object-contain" />
          <div className="leading-tight">
            <p className={cn("text-base font-semibold tracking-tight", t.brand)}>TapGenie</p>
            <p className={cn("text-xs", t.tag)}>{brandTag}</p>
          </div>
        </Link>

        {top && <div className="px-3 pb-2">{top}</div>}

        {/* Navigation */}
        <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-3">
          {groups.map((group, gi) => (
            <div key={group.label ?? gi}>
              {group.label && <p className={cn("mb-1 px-3 text-xs font-medium", t.label)}>{group.label}</p>}
              <ul className="space-y-0.5">
                {group.items.map((item) => {
                  const active = isActive(item);
                  return (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        onClick={() => setOpen(false)}
                        aria-current={active ? "page" : undefined}
                        className={cn(
                          "group flex items-center gap-3 rounded-control px-3 py-2 text-sm font-medium transition-colors",
                          active ? t.itemActive : t.item
                        )}
                      >
                        <item.icon className={cn("size-4 shrink-0", active ? t.iconActive : t.icon)} />
                        <span className="flex-1 truncate">{item.name}</span>
                        {!!item.count && (
                          <span
                            className={cn(
                              "min-w-5 rounded-full px-1.5 text-center text-xs leading-5",
                              active ? t.countActive : t.count
                            )}
                          >
                            {item.count > 99 ? "99+" : item.count}
                          </span>
                        )}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>

        {bottom && <div className="px-3 pb-3">{bottom}</div>}

        {/* User */}
        <div className={cn("flex items-center gap-3 border-t px-4 py-3", t.footer)}>
          <div className={cn("flex size-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold", t.avatar)}>
            {initials(user.name, user.email)}
          </div>
          <div className="min-w-0 flex-1">
            <p className={cn("truncate text-sm font-medium", t.userName)}>{user.name || "Account"}</p>
            <p className={cn("truncate text-xs", t.userEmail)}>{user.email}</p>
          </div>
          <button
            type="button"
            onClick={() => signOut({ callbackUrl: "/login" })}
            title="Sign out"
            aria-label="Sign out"
            className={cn("rounded-control p-1.5 transition-colors", t.signOut)}
          >
            <LogOut className="size-4" />
          </button>
        </div>
      </aside>
    </>
  );
}
