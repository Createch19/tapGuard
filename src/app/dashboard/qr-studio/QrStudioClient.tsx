"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  QrCode,
  CreditCard,
  Sparkles,
  Layers,
  ArrowRight,
  ShieldCheck,
  CheckCircle2,
  ExternalLink,
} from "lucide-react";
import ThematicQrGenerator from "@/components/qr/ThematicQrGenerator";
import { Card, CardBody, Input, PageHeader, Select } from "@/components/ui";

interface CardOption {
  id: string;
  shortCode: string;
  urlSlug: string;
  label?: string | null;
  fullUrl: string;
}

interface QrStudioClientProps {
  tenantName: string;
  tenantPlan: string;
  businessType?: string | null;
  cards: CardOption[];
  defaultUrl: string;
}

export default function QrStudioClient({
  tenantName,
  tenantPlan,
  businessType,
  cards,
  defaultUrl,
}: QrStudioClientProps) {
  const [selectedCardId, setSelectedCardId] = useState<string>(
    cards[0]?.id || "custom"
  );
  const [customInputUrl, setCustomInputUrl] = useState<string>(defaultUrl);

  const selectedCard = cards.find((c) => c.id === selectedCardId);
  const activeUrl = selectedCard ? selectedCard.fullUrl : customInputUrl;

  return (
    <div className="space-y-6">
      <PageHeader
        title="QR Studio"
        description="Design branded QR codes with your colours, shapes and logo for counter stands and table tents."
      />

      <Card>
        <CardBody className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <div className="flex size-9 shrink-0 items-center justify-center rounded-control bg-primary-soft text-primary">
              <CreditCard className="size-4" />
            </div>
            <div>
              <p className="text-sm font-medium text-ink">What the QR code opens</p>
              <p className="text-sm text-ink-muted">Pick one of your cards, or enter any link.</p>
            </div>
          </div>
          <div className="flex flex-col items-stretch gap-2 sm:flex-row sm:items-center">
            {cards.length > 0 && (
              <Select
                value={selectedCardId}
                onChange={(e) => setSelectedCardId(e.target.value)}
                className="w-auto"
                aria-label="Choose card"
              >
                {cards.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.shortCode} – {c.label || "Card"}
                  </option>
                ))}
                <option value="custom">Custom link</option>
              </Select>
            )}
            {selectedCardId === "custom" && (
              <Input
                type="url"
                value={customInputUrl}
                onChange={(e) => setCustomInputUrl(e.target.value)}
                placeholder="https://…"
                className="min-w-[240px]"
                aria-label="Custom link"
              />
            )}
          </div>
        </CardBody>
      </Card>

      {/* Main Thematic Generator Component */}
      <ThematicQrGenerator
        initialUrl={activeUrl}
        cardShortCode={selectedCard?.shortCode}
        cardLabel={selectedCard?.label || tenantName}
        tenantName={tenantName}
        tenantPlan={tenantPlan}
      />

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {[
          { title: "Print size", text: "For stands and counter acrylics, print at least 4×4 cm (5×5 cm is better) so phones scan it instantly." },
          { title: "SVG for signage", text: "Download SVG for engraving, wooden stands, wall vinyl or print shops — it stays sharp at any size." },
          { title: "Easy to scan", text: "Keep strong contrast between the dots and the background so it scans well even in dim light." },
        ].map((tip) => (
          <div key={tip.title} className="rounded-card border border-line bg-surface p-4 shadow-card">
            <p className="flex items-center gap-1.5 text-sm font-medium text-ink">
              <CheckCircle2 className="size-4 text-primary" />
              {tip.title}
            </p>
            <p className="mt-1 text-sm leading-relaxed text-ink-muted">{tip.text}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
