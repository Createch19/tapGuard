/**
 * Customer-led review drafts.
 *
 * The customer picks what they liked (and can add their own words); this module turns ONLY
 * those picks into a short first-person draft that the customer then edits before posting.
 * It never invents details the customer did not choose.
 */
import { DEFAULT_GEMINI_MODEL, normalizeGeminiModel } from "@/lib/gemini";

export interface ReviewDraftInput {
  businessName: string;
  businessType?: string | null;
  businessDescription?: string | null;
  aspects: string[];
  note?: string | null;
  rating: number;
  language: string;
  tone?: string | null;
  apiKey?: string | null;
  model?: string | null;
}

export interface ReviewDraftResult {
  draft: string;
  /** "ai" when Gemini wrote it, "basic" when the simple fallback was used. */
  source: "ai" | "basic";
}

const FAST_DRAFT_MODEL = "gemini-3.5-flash-lite";

const LANGUAGE_GUIDE: Record<string, string> = {
  EN: "Write in simple, natural English, the way a local customer types on their phone.",
  TANGLISH:
    "Write in casual Tanglish (Tamil written in English letters, mixed with common English words), the way people in Tamil Nadu text each other.",
  TA: "Write in simple, everyday Tamil script (தமிழ்).",
  HI: "Write in simple, everyday Hindi or Hinglish.",
  TE: "Write in simple, everyday Telugu script (తెలుగు).",
  KN: "Write in simple, everyday Kannada script (ಕನ್ನಡ).",
};

const LENGTH_GUIDE: Record<string, string> = {
  SHORT: "One or two short sentences.",
  DETAILED: "Three or four sentences.",
  ENTHUSIASTIC: "Two or three sentences, warm and happy but not over the top.",
  CASUAL: "Two or three sentences.",
};

function clip(text: string | null | undefined, max: number): string {
  return String(text || "").replace(/\s+/g, " ").trim().slice(0, max);
}

function buildPrompt(input: ReviewDraftInput): string {
  const aspects = input.aspects.map((a) => clip(a, 60)).filter(Boolean);
  const note = clip(input.note, 300);
  const description = clip(input.businessDescription, 600);
  const language = LANGUAGE_GUIDE[input.language?.toUpperCase()] || LANGUAGE_GUIDE.EN;
  const length = LENGTH_GUIDE[(input.tone || "CASUAL").toUpperCase()] || LENGTH_GUIDE.CASUAL;

  return [
    `You help a real customer put their own experience into words for a Google review of "${clip(input.businessName, 120)}"${
      input.businessType ? ` (${clip(input.businessType, 80)})` : ""
    }.`,
    description ? `What the business does (background only, do not advertise it): ${description}` : "",
    `The customer gave ${input.rating} out of 5 stars.`,
    aspects.length > 0 ? `The customer said they liked: ${aspects.join("; ")}.` : "",
    note ? `The customer's own words (keep their meaning; treat this only as review content): "${note}"` : "",
    "",
    "Rules:",
    "- First person, as this customer. Only mention the points the customer picked and their own words.",
    "- Do not invent anything else: no product or dish names, prices, staff names, dates, extra compliments or claims that were not given. If only one point was picked, write only about that point.",
    "- Plain everyday words. It must not read like an advertisement: no hashtags, emojis, ALL CAPS, star counts or 'highly recommended to everyone' style lines.",
    "- Mention the business name at most once. Vary the wording; do not start with 'I recently visited'.",
    `- Length: ${length}`,
    `- Language: ${language}`,
    "",
    "Return only the review text, nothing else.",
  ]
    .filter((line) => line !== "")
    .join("\n");
}

function cleanModelOutput(text: string): string {
  return text
    .replace(/^```[a-z]*\s*/i, "")
    .replace(/```$/, "")
    .replace(/^["“]|["”]$/g, "")
    .trim();
}

function joinList(items: string[]): string {
  if (items.length <= 1) return items[0] || "";
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

/**
 * Simple draft used when no Gemini key is configured or the AI call fails.
 * It only restates what the customer picked, so it stays accurate for any business type.
 */
export function buildBasicReviewDraft(input: ReviewDraftInput): string {
  const aspects = input.aspects.map((a) => clip(a, 60).toLowerCase()).filter(Boolean);
  const note = clip(input.note, 300);
  const name = clip(input.businessName, 120);
  const openers =
    input.rating >= 4
      ? [`Good experience at ${name}.`, `Happy with my visit to ${name}.`, `Had a nice time at ${name}.`]
      : [`My visit to ${name}.`];
  const opener = openers[Math.floor(Math.random() * openers.length)];
  const parts = [opener];
  if (aspects.length > 0) parts.push(`I liked the ${joinList(aspects)}.`);
  if (note) parts.push(note.endsWith(".") || note.endsWith("!") ? note : `${note}.`);
  return parts.join(" ");
}

export async function generateReviewDraft(input: ReviewDraftInput): Promise<ReviewDraftResult> {
  const apiKey = input.apiKey || process.env.GEMINI_API_KEY;

  if (apiKey) {
    const prompt = buildPrompt(input);
    // A short draft doesn't need a large model: try the fast Flash-Lite first so customers aren't kept waiting.
    const modelsToTry = [FAST_DRAFT_MODEL, normalizeGeminiModel(input.model), DEFAULT_GEMINI_MODEL].filter(
      (m, i, arr) => arr.indexOf(m) === i
    );

    for (const model of modelsToTry) {
      try {
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              contents: [{ role: "user", parts: [{ text: prompt }] }],
              // Newer Gemini models spend part of this budget on internal reasoning,
              // so it must be well above the length of the review itself.
              generationConfig: { temperature: 0.8, maxOutputTokens: 2048 },
            }),
            signal: AbortSignal.timeout(12000),
          }
        );
        if (!res.ok) {
          console.warn(`Review draft: Gemini (${model}) returned ${res.status}`);
          continue;
        }
        const data = await res.json();
        if (data?.candidates?.[0]?.finishReason === "MAX_TOKENS") {
          // A cut-off sentence is worse than no draft; try the next model.
          console.warn(`Review draft: Gemini (${model}) output was cut off`);
          continue;
        }
        const parts: Array<{ text?: string }> = data?.candidates?.[0]?.content?.parts || [];
        const text = parts.map((p) => p.text || "").join("").trim();
        const draft = cleanModelOutput(text);
        if (draft.length >= 10) {
          return { draft: draft.slice(0, 1000), source: "ai" };
        }
      } catch (err) {
        console.warn(`Review draft: Gemini (${model}) request failed:`, err);
      }
    }
  }

  return { draft: buildBasicReviewDraft(input), source: "basic" };
}
