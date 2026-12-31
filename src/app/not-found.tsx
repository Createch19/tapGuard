import Image from "next/image";
import type { Metadata } from "next";
import Link from "next/link";
import { CreditCard, Home, LifeBuoy } from "lucide-react";

export const metadata: Metadata = { title: "Page not found — TapGenie" };

export default function NotFound() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-[#F8F9FA] px-4 py-16 text-center">
      <Image src="/brand/tapgenie-icon.png" alt="TapGenie Logo" width={48} height={48} className="w-12 h-12 object-contain" />
      <p className="mt-6 text-xs font-bold uppercase tracking-widest text-teal-600">404</p>
      <h1 className="mt-2 text-3xl font-black tracking-tight text-slate-950">
        This page could not be found
      </h1>
      <p className="mt-2 max-w-md text-sm text-slate-600">
        The link may be old, or the card code may have been typed incorrectly.
        Check the code printed on your card, or use one of these instead.
      </p>
      <div className="mt-8 flex flex-col gap-3 sm:flex-row">
        <Link
          href="/"
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-teal-600 px-5 py-3 text-sm font-semibold text-white hover:bg-teal-700"
        >
          <Home className="w-4 h-4" /> Go home
        </Link>
        <Link
          href="/claim"
          className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-5 py-3 text-sm font-semibold text-slate-800 hover:bg-slate-50"
        >
          <CreditCard className="w-4 h-4 text-teal-600" /> Activate a card
        </Link>
        <a
          href="mailto:support@creaitechnology.com"
          className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-5 py-3 text-sm font-semibold text-slate-800 hover:bg-slate-50"
        >
          <LifeBuoy className="w-4 h-4 text-teal-600" /> Contact support
        </a>
      </div>
    </main>
  );
}
