import Image from "next/image";
import type { Metadata } from "next";
import Link from "next/link";
import { Star, Smartphone, CreditCard, Share2, ArrowRight } from "lucide-react";

export const metadata: Metadata = {
  title: "Live demo — TapGenie",
  description: "See what customers see when they tap a TapGenie NFC card or scan a QR code.",
};

/**
 * Safe, self-contained demo. This page must never point at a live customer
 * card: demo traffic should not land on (or be counted against) a real
 * business, and a real card's redirect must never become the homepage demo.
 */
const MODES = [
  {
    id: "review",
    icon: Star,
    title: "Google review flow",
    body: "The customer taps the card and lands on your official Google review screen. Every customer gets the same link — no filtering, no gating.",
    previewTitle: "How was your experience today?",
    previewBody: "Tap to leave an authentic review on Google",
  },
  {
    id: "microsite",
    icon: Smartphone,
    title: "Business microsite & UPI",
    body: "A mobile profile with your catalogue, hours, WhatsApp, call, directions and your UPI ID for direct payment.",
    previewTitle: "The Artisan Bakery & Café",
    previewBody: "Menu · WhatsApp · Directions · Pay via UPI",
  },
  {
    id: "social",
    icon: Share2,
    title: "Social hub",
    body: "One tap opens your Instagram, Facebook, YouTube and other profiles so in-store visitors become followers.",
    previewTitle: "Connect with us",
    previewBody: "Instagram · Facebook · YouTube",
  },
] as const;

export default async function DemoPage({
  searchParams,
}: {
  searchParams: Promise<{ mode?: string }>;
}) {
  const { mode } = await searchParams;
  const active = MODES.find((m) => m.id === mode) ?? MODES[0];

  return (
    <main className="min-h-screen bg-[#F8F9FA] px-4 py-10 sm:px-8">
      <div className="mx-auto max-w-4xl">
        <Link href="/" className="flex items-center gap-2 font-bold text-lg text-slate-900">
          <Image src="/brand/tapgenie-icon.png" alt="TapGenie Logo" width={32} height={32} className="w-8 h-8 object-contain" />
          <span>TapGenie</span>
        </Link>

        <h1 className="mt-10 text-3xl font-black tracking-tight text-slate-950">
          This is what your customer sees
        </h1>
        <p className="mt-2 max-w-2xl text-sm text-slate-600">
          A sample tap page using demo content only — no real business card is
          involved. Pick a mode to preview it.
        </p>

        <div className="mt-6 flex flex-wrap gap-2" role="tablist" aria-label="Demo modes">
          {MODES.map((m) => (
            <Link
              key={m.id}
              href={`/demo?mode=${m.id}`}
              role="tab"
              aria-selected={m.id === active.id}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition-colors ${
                m.id === active.id
                  ? "bg-teal-600 text-white"
                  : "bg-white text-slate-700 border border-slate-200 hover:bg-slate-50"
              }`}
            >
              <m.icon className="w-3.5 h-3.5" />
              {m.title}
            </Link>
          ))}
        </div>

        <div className="mt-8 grid gap-6 md:grid-cols-2 items-start">
          <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="text-base font-bold text-slate-900">{active.title}</h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">{active.body}</p>
            <Link
              href="/claim"
              className="mt-5 inline-flex items-center gap-2 rounded-xl bg-teal-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-700"
            >
              <CreditCard className="w-4 h-4" />
              Activate your card
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>

          {/* Phone preview */}
          <div className="mx-auto w-full max-w-[300px] rounded-[2rem] border border-slate-300 bg-slate-900 p-2 shadow-xl">
            <div className="rounded-[1.7rem] bg-white px-5 py-8 text-center">
              <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-teal-50 text-teal-600">
                <active.icon className="w-6 h-6" />
              </div>
              <p className="text-sm font-bold text-slate-900">{active.previewTitle}</p>
              <p className="mt-1 text-xs text-slate-500">{active.previewBody}</p>
              {active.id === "review" && (
                <p className="mt-4 text-lg tracking-widest text-amber-400" aria-label="Five stars">
                  ★★★★★
                </p>
              )}
              <span className="mt-6 block rounded-xl bg-teal-600 px-4 py-2.5 text-xs font-bold text-white">
                {active.id === "review" ? "Write a Google review" : "Open"}
              </span>
              <p className="mt-3 text-[10px] text-slate-400">Demo preview — buttons are illustrative</p>
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}
