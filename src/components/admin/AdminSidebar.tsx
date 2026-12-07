"use client";

import React from "react";
import Link from "next/link";
import {
  LayoutDashboard,
  Building2,
  CreditCard,
  SlidersHorizontal,
  PackagePlus,
  ScrollText,
  Users,
  ArrowLeftRight,
  FileSearch,
} from "lucide-react";
import AppSidebar, { type NavGroup } from "@/components/layout/AppSidebar";

interface AdminSidebarProps {
  user: {
    name?: string | null;
    email: string;
    role: string;
  };
}

const groups: NavGroup[] = [
  { items: [{ name: "Overview", href: "/admin", icon: LayoutDashboard, exact: true }] },
  {
    label: "Customers",
    items: [
      { name: "Tenants", href: "/admin/tenants", icon: Building2 },
      { name: "Subscriptions", href: "/admin/subscriptions", icon: CreditCard },
      { name: "Users", href: "/admin/users", icon: Users },
    ],
  },
  {
    label: "Sales & Stock",
    items: [
      { name: "Sales Audit", href: "/admin/sales-audit", icon: FileSearch },
      { name: "Card Inventory", href: "/admin/inventory", icon: PackagePlus },
      { name: "Plans", href: "/admin/plan-config", icon: SlidersHorizontal },
    ],
  },
  {
    label: "System",
    items: [{ name: "Audit Trail", href: "/admin/audit-logs", icon: ScrollText }],
  },
];

export default function AdminSidebar({ user }: AdminSidebarProps) {
  return (
    <AppSidebar
      theme="dark"
      brandTag="Super admin"
      mobileTitle="TapGenie Admin"
      groups={groups}
      user={user}
      bottom={
        <Link
          href="/dashboard"
          className="flex items-center justify-center gap-2 rounded-control border border-slate-700 px-3 py-2 text-sm font-medium text-slate-300 transition-colors hover:bg-slate-800 hover:text-white"
        >
          <ArrowLeftRight className="size-4 text-teal-400" />
          Switch to Business View
        </Link>
      }
    />
  );
}
