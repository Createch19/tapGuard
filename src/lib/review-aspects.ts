/**
 * "What did you like?" options shown to customers on the review page.
 * Safe to import from client components (no server-only dependencies).
 */

/** Maximum number of options shown to a customer. */
export const MAX_REVIEW_ASPECTS = 12;

/** Maximum number of options a customer can pick for one draft. */
export const MAX_PICKED_ASPECTS = 5;

/** Used when a tenant has not added any keywords. Neutral enough for any kind of business. */
export const DEFAULT_REVIEW_ASPECTS = [
  "friendly staff",
  "quick service",
  "good value for money",
  "clean and well kept",
  "good quality",
];

/** Clean a tenant's keyword list into the options shown to customers. */
export function getReviewAspects(keywords: string[] | null | undefined): string[] {
  const seen = new Set<string>();
  const cleaned: string[] = [];
  for (const raw of keywords || []) {
    const k = String(raw).trim().replace(/\s+/g, " ");
    const key = k.toLowerCase();
    if (!k || k.length > 60 || seen.has(key)) continue;
    seen.add(key);
    cleaned.push(k);
    if (cleaned.length >= MAX_REVIEW_ASPECTS) break;
  }
  return cleaned.length > 0 ? cleaned : DEFAULT_REVIEW_ASPECTS;
}
