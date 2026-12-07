"use client";

import React, { useState } from "react";
import { CreditCard, Search, TrendingUp, Sparkles } from "lucide-react";
import { formatDate, formatNumber } from "@/lib/format-date";

interface SubscriptionItem {
  id: string;
  tenantName: string;
  tenantSlug: string;
  plan: string;
  status: string;
  billingCycle: string;
  pricePaid: number;
  currency: string;
  currentPeriodEnd?: string | null;
  createdAt: string;
}

interface SubscriptionsClientProps {
  subscriptions: SubscriptionItem[];
  mrr: number;
  lifetimeRev: number;
}

export default function SubscriptionsClient({
  subscriptions,
  mrr,
  lifetimeRev,
}: SubscriptionsClientProps) {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");

  const filtered = subscriptions.filter((sub) => {
    const q = search.toLowerCase();
    const matchesSearch =
      sub.tenantName.toLowerCase().includes(q) ||
      sub.plan.toLowerCase().includes(q);
    const matchesStatus =
      statusFilter === "all" ||
      sub.status.toLowerCase() === statusFilter.toLowerCase();
    return matchesSearch && matchesStatus;
  });

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 ">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-ink">
            Subscriptions
          </h1>
          <p className="text-sm text-ink-muted mt-1">
            Monthly revenue, lifetime licences and upcoming renewals.
          </p>
        </div>
      </div>

      {/* Financial Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-surface p-5 rounded-card border border-line shadow-card">
          <div className="flex items-center justify-between text-ink-subtle mb-2">
            <span className="text-xs font-semibold text-ink-muted">
              Active MRR
            </span>
            <div className="w-8 h-8 rounded-control bg-teal-50 text-teal-600 flex items-center justify-center">
              <TrendingUp className="w-4 h-4" />
            </div>
          </div>
          <div className="text-3xl font-semibold text-ink mb-0.5">
            ₹{formatNumber(mrr)}
          </div>
          <div className="text-xs text-ink-subtle">Monthly recurring income</div>
        </div>

        <div className="bg-surface p-5 rounded-card border border-line shadow-card">
          <div className="flex items-center justify-between text-ink-subtle mb-2">
            <span className="text-xs font-semibold text-ink-muted">
              Lifetime Collections
            </span>
            <div className="w-8 h-8 rounded-control bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <Sparkles className="w-4 h-4" />
            </div>
          </div>
          <div className="text-3xl font-semibold text-ink mb-0.5">
            ₹{formatNumber(lifetimeRev)}
          </div>
          <div className="text-xs text-ink-subtle">One-time basic lifetime plans</div>
        </div>

        <div className="bg-surface p-5 rounded-card border border-line shadow-card">
          <div className="flex items-center justify-between text-ink-subtle mb-2">
            <span className="text-xs font-semibold text-ink-muted">
              Total Subscriptions
            </span>
            <div className="w-8 h-8 rounded-control bg-sky-50 text-sky-600 flex items-center justify-center">
              <CreditCard className="w-4 h-4" />
            </div>
          </div>
          <div className="text-3xl font-semibold text-ink mb-0.5">
            {subscriptions.length}
          </div>
          <div className="text-xs text-emerald-600 font-semibold">
            100% active billing
          </div>
        </div>
      </div>

      {/* Filter and Search */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-ink-subtle absolute left-3.5 top-3" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by tenant name or plan..."
            className="w-full pl-10 pr-4 py-2.5 bg-surface border border-line rounded-card text-sm focus:outline-none focus:ring-2 focus:ring-teal-500 shadow-card"
          />
        </div>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-4 py-2.5 bg-surface border border-line rounded-card text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-teal-500 shadow-card"
        >
          <option value="all">All Statuses</option>
          <option value="active">Active Only</option>
          <option value="trialing">Trialing</option>
          <option value="cancelled">Cancelled</option>
        </select>
      </div>

      {/* Table */}
      <div className="bg-surface rounded-card border border-line shadow-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-surface-muted/80 border-b border-line text-ink-muted font-semibold text-xs">
                <th className="py-3.5 px-5">Subscriber Business</th>
                <th className="py-3.5 px-4">Plan & Billing</th>
                <th className="py-3.5 px-4">Price Paid</th>
                <th className="py-3.5 px-4">Status</th>
                <th className="py-3.5 px-4">Renewal / Expiry</th>
                <th className="py-3.5 px-5 text-right">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {filtered.map((sub) => (
                <tr key={sub.id} className="hover:bg-surface-muted/60 transition-colors">
                  <td className="py-4 px-5">
                    <div className="font-semibold text-ink">
                      {sub.tenantName}
                    </div>
                    <div className="text-xs font-mono text-ink-subtle">
                      /{sub.tenantSlug}
                    </div>
                  </td>

                  <td className="py-4 px-4">
                    <div className="font-semibold text-ink">{sub.plan}</div>
                    <div className="text-xs text-ink-subtle font-mono">
                      {sub.billingCycle}
                    </div>
                  </td>

                  <td className="py-4 px-4 font-semibold text-ink text-sm">
                    ₹{formatNumber(sub.pricePaid)}
                  </td>

                  <td className="py-4 px-4">
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                      {sub.status}
                    </span>
                  </td>

                  <td className="py-4 px-4 text-ink-muted text-xs">
                    {sub.billingCycle === "LIFETIME"
                      ? "Never (Lifetime)"
                      : sub.currentPeriodEnd
                      ? formatDate(sub.currentPeriodEnd)
                      : "Ongoing"}
                  </td>

                  <td className="py-4 px-5 text-right">
                    <span className="text-xs text-ink-subtle">
                      {formatDate(sub.createdAt)}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
