export type GeminiTone = "SOFT" | "WARM" | "PROFESSIONAL" | "ENTHUSIASTIC" | "CASUAL" | "SHORT" | "LUXURY" | "CUSTOM";
export type GeminiReplyLength = "1_SENTENCE" | "2_SENTENCES" | "3_4_SENTENCES";
import { generateReviewSentences, SupportedLanguage } from "./sentence-generator";

export interface GeminiReviewContext {
  rating: number;
  reviewerName: string;
  comment: string;
  businessName: string;
  businessType?: string | null;
  brandTone?: GeminiTone | string;
  replyLength?: GeminiReplyLength | string;
  knowledgeBase?: string | null;
  customPersona?: string | null;
  apiKey?: string | null;
  model?: string;
}

export interface GeminiQAContext {
  question: string;
  businessName: string;
  businessType?: string | null;
  brandTone?: GeminiTone;
  knowledgeBase?: string | null;
  menuContext?: string | null;
  escalationPhone?: string | null;
  apiKey?: string | null;
  model?: string;
}

/**
 * Generate an authentic, policy-compliant reply to a Google Review
 */
export const DEFAULT_GEMINI_MODEL = "gemini-3.5-flash";

export function normalizeGeminiModel(model?: string | null): string {
  if (!model || model.startsWith("gemini-1.5") || model.startsWith("gemini-2.0")) {
    return DEFAULT_GEMINI_MODEL;
  }
  return model;
}

export async function generateReviewReply(context: GeminiReviewContext): Promise<string> {
  const {
    rating,
    reviewerName,
    comment,
    businessName,
    businessType = "Business",
    brandTone = "SOFT",
    replyLength = "2_SENTENCES",
    knowledgeBase = "",
    customPersona = "",
    apiKey = process.env.GEMINI_API_KEY,
    model = DEFAULT_GEMINI_MODEL,
  } = context;

  const targetModel = normalizeGeminiModel(model);

  // Prompt construction
  const toneInstructions = {
    SOFT: "Soft, gentle, humble, and deeply polite. Express heartfelt modesty, quiet gratitude, and respect without sounding boastful.",
    WARM: "Warm, hospitable, gracious, and appreciative. Express genuine gratitude for their patronage.",
    PROFESSIONAL: "Polite, courteous, formal, and reassuring. Focus on high standards, reliability, and service excellence.",
    ENTHUSIASTIC: "Energetic, excited, and vibrant. Express high energy, passion, and excitement for their support!",
    CASUAL: "Friendly, upbeat, modern, and conversational. Like a great local neighborhood host.",
    SHORT: "Punchy, concise, sincere, and direct.",
    LUXURY: "Refined, elegant, bespoke, and welcoming. Highlight dedication to craft and unforgettable experiences.",
    CUSTOM: customPersona || "Friendly, professional, and authentic.",
  }[brandTone as string] || "Soft, gentle, and polite.";

  const lengthInstructions = {
    "1_SENTENCE": "Length constraint: Exactly 1 single well-crafted sentence. Do not write more than 1 sentence under any circumstance.",
    "2_SENTENCES": "Length constraint: Exactly 2 complete sentences. Sentence 1 directly acknowledges what they mentioned; Sentence 2 thanks them and welcomes them back.",
    "3_4_SENTENCES": "Length constraint: Between 3 and 4 thoughtful sentences. Give an in-depth, attentive response referencing their feedback.",
  }[replyLength as string] || "Length constraint: Exactly 2 complete sentences.";

  const systemPrompt = `You are the official business owner/manager of "${businessName}" (${businessType}).
A customer left a ${rating}-star Google Review.
Your task is to draft a personalized, authentic, and high-impact reply to be published on Google Maps.

Tone Directive: ${toneInstructions}
${lengthInstructions}
${customPersona ? `Custom Brand Persona: ${customPersona}` : ""}

Store Knowledge & Policies:
${knowledgeBase || "Standard local hospitality and customer satisfaction focus."}

Guidelines:
1. Greet the customer by name ("${reviewerName}") unless anonymous.
2. CAREFULLY READ AND VIEW THE CUSTOMER'S EXACT COMMENT:
   - Identify the specific things they mentioned (e.g. staff behavior, specific items, sports equipment, service speed, prices, cleanliness).
   - Directly respond to what they actually said. NEVER use generic stock templates or forced robotic keyword stuffing.
   - If the comment is in Tamil, Tanglish (colloquial Tamil in English script like "semma experience", "super quality"), or regional phrasing, respond naturally with cultural warmth and respect.
3. Strictly follow the sentence length directive: ${lengthInstructions}
4. For 4-5★ reviews: Warmly thank them for the specific points they loved.
5. For 1-3★ reviews: Express sincere empathy, apologize humbly for falling short, and offer direct management contact to resolve.
6. Return ONLY the final response text without quotes, markdown headers, or prefixes.`;

  const userPrompt = `Customer Name: ${reviewerName}
Rating: ${rating} / 5 Stars
Review Comment: "${comment || "No written text provided, just star rating."}"`;

  // If Gemini API key is configured, call official Gemini REST endpoint
  if (apiKey) {
    const modelsToTry = [
      targetModel,
      "gemini-3.5-flash-lite",
      "gemini-3.1-flash-lite",
      "gemini-3.5-flash",
    ].filter((m, idx, arr) => arr.indexOf(m) === idx);

    for (const activeModel of modelsToTry) {
      try {
        const response = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${activeModel}:generateContent?key=${apiKey}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              contents: [
                {
                  role: "user",
                  parts: [{ text: `${systemPrompt}\n\n${userPrompt}` }],
                },
              ],
              generationConfig: {
                temperature: 0.85,
                maxOutputTokens: 2500,
              },
            }),
          }
        );

        if (response.ok) {
          const data = await response.json();
          const candidate = data?.candidates?.[0]?.content?.parts?.find((p: any) => p.text)?.text?.trim();
          if (candidate) {
            return candidate;
          }
        } else {
          console.warn(`Gemini (${activeModel}) returned non-200 status:`, response.status);
        }
      } catch (err) {
        console.warn(`Gemini (${activeModel}) request failed:`, err);
      }
    }
  }

  // Heuristic Grounded Fallback
  return generateHeuristicReviewReply({
    rating,
    reviewerName,
    comment,
    businessName,
    brandTone: brandTone as GeminiTone,
    replyLength,
  });
}

/**
 * Generate a contextually grounded answer to a Google Maps public question
 */
export async function generateQuestionAnswer(context: GeminiQAContext): Promise<string> {
  const {
    question,
    businessName,
    businessType = "Business",
    brandTone = "WARM",
    knowledgeBase = "",
    menuContext = "",
    escalationPhone = "",
    apiKey = process.env.GEMINI_API_KEY,
    model = DEFAULT_GEMINI_MODEL,
  } = context;

  const targetModel = normalizeGeminiModel(model);

  const systemPrompt = `You are the official representative of "${businessName}" (${businessType}) on Google Maps.
A prospective customer asked a public question on our Google Maps profile.
Your task is to provide a helpful, accurate, and concise answer grounded exclusively in our verified store knowledge.

Store Knowledge & Policies:
${knowledgeBase || "Open daily. Friendly local service."}
${menuContext ? `Menu & Offerings:\n${menuContext}` : ""}
${escalationPhone ? `Store Contact: ${escalationPhone}` : ""}

Rules:
1. Answer the question directly in 1 to 3 clear sentences.
2. If the question asks about parking, dietary options, hours, or pet policies, rely strictly on the provided knowledge.
3. If information is not in the knowledge base, politely state what is known and invite them to call ${escalationPhone || "us directly"} for quick confirmation.
4. Tone: Helpful, welcoming, and accurate.
5. Return ONLY the answer text.`;

  const userPrompt = `Question on Google Maps: "${question}"`;

  if (apiKey) {
    const modelsToTry = [
      targetModel,
      "gemini-3.5-flash-lite",
      "gemini-3.1-flash-lite",
      "gemini-3.5-flash",
    ].filter((m, idx, arr) => arr.indexOf(m) === idx);

    for (const activeModel of modelsToTry) {
      try {
        const response = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${activeModel}:generateContent?key=${apiKey}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              contents: [
                {
                  role: "user",
                  parts: [
                    { text: `${systemPrompt}\n\n${userPrompt}` }
                  ],
                },
              ],
              generationConfig: {
                temperature: 0.4,
                maxOutputTokens: 2500,
              },
            }),
          }
        );

        if (response.ok) {
          const data = await response.json();
          const candidate = data?.candidates?.[0]?.content?.parts?.find((p: any) => p.text)?.text?.trim();
          if (candidate) {
            return candidate;
          }
        }
      } catch (err) {
        console.warn(`Gemini QA call error (${activeModel}), falling back:`, err);
      }
    }
  }

  // Heuristic QA Fallback
  return generateHeuristicQAAnswer({
    question,
    businessName,
    knowledgeBase: knowledgeBase || "",
    escalationPhone: escalationPhone || "",
  });
}

export interface GeminiKeywordReviewParams {
  businessName: string;
  businessType?: string | null;
  keywords: string[];
  language?: string; // "EN" | "TANGLISH" | "TA" | "HI" | "TE" | "KN"
  tone?: "CASUAL" | "ENTHUSIASTIC" | "DETAILED" | "SHORT" | string;
  count?: number;
  catalogContext?: string | null;
  knowledgeBase?: string | null;
  apiKey?: string | null;
  model?: string;
}

/**
 * Generate authentic, high-converting customer reviews grounded in the tenant's business using Gemini API
 */
export async function generateDynamicKeywordReviews(
  params: GeminiKeywordReviewParams
): Promise<string[]> {
  const {
    businessName,
    businessType = "Business",
    keywords = [],
    language = "EN",
    tone = "CASUAL",
    count = 5,
    catalogContext = "",
    knowledgeBase = "",
    apiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY,
    model = DEFAULT_GEMINI_MODEL,
  } = params;

  const targetModel = normalizeGeminiModel(model);

  const validCount = Math.max(1, Math.min(count, 15));
  const cleanKeywords = keywords.map((k) => k.trim()).filter(Boolean);
  const kwList = cleanKeywords.length > 0 ? cleanKeywords.join(", ") : "quality service, great hospitality";

  const langInstructions: Record<string, string> = {
    EN: "Write in natural, fluent, conversational English as written by genuine local customers. Sound warm, human, and authentic.",
    TANGLISH: "Write in authentic colloquial Tanglish (Tamil written in English Latin alphabet as spoken daily by customers in Chennai and Tamil Nadu). Use natural regional terms like 'semma', 'vera level', 'romba nalla', 'kandippa must try', 'super quality', 'staff ellam polite ah irundhanga'. Do NOT write pure formal English.",
    TA: "Write in natural, conversational, polite Tamil script (தமிழ்). Use respectful, appreciative vocabulary that local guests naturally write.",
    HI: "Write in natural, conversational Hindi/Hinglish (हिन्दी/Hinglish). Warm, enthusiastic, and authentic (e.g. 'lajawab', 'shandar service', 'ekdam best', 'family ke sath aane ke liye best jagah').",
    TE: "Write in natural conversational Telugu script (తెలుగు). Warm, authentic, appreciative, and culturally polite.",
    KN: "Write in natural conversational Kannada script (ಕನ್ನಡ). Warm, authentic, appreciative, and culturally polite.",
  };

  const targetLangGuide = langInstructions[language.toUpperCase()] || langInstructions["EN"];

  const toneGuide = {
    CASUAL: "Friendly, relaxed, and conversational. Like a customer telling a friend about a great local discovery.",
    ENTHUSIASTIC: "Energetic, excited, and full of praise. Emphasize why this place exceeded expectations.",
    DETAILED: "Informative and specific (2-3 sentences), mentioning the experience, item quality, and staff hospitality.",
    SHORT: "Punchy, concise (1-2 sentences), impactful, and straight to the point.",
  }[tone] || "Friendly and positive.";

  const systemPrompt = `You are an elite Google Review generation AI for local storefronts.
Your job is to generate ${validCount} diverse, completely unique 5-star Google Review recommendations written from the perspective of real, satisfied customers of "${businessName}" (${businessType}).

CRITICAL REQUIREMENTS:
1. SPECIFIC TO THE BUSINESS: Each review MUST be deeply rooted in the trade and craft of "${businessType}". Mention sensory details, items, or interactions authentic to this specific business (e.g. for a bakery: fresh oven aroma, buttery crust, espresso; for a salon: skilled styling, hair wash, hygiene; for a clinic: painless care, gentle doctor; for auto: honest pricing, smooth engine, quick service).
2. KEYWORD INTEGRATION: Naturally weave in one or more of these target keywords into each review: [${kwList}]. NEVER keyword-stuff. They must read seamlessly.
3. LANGUAGE DIRECTIVE: ${targetLangGuide}
4. TONE: ${toneGuide}
5. DIVERSITY: Ensure every review has a distinct angle (e.g. one praising a specific signature item, one praising the welcoming staff & ambience, one recommending it for families/friends, one short punchy review).
${catalogContext ? `Verified Store Menu & Offerings Context: ${catalogContext}` : ""}
${knowledgeBase ? `Store Background & Values: ${knowledgeBase}` : ""}

OUTPUT FORMAT:
Return ONLY a valid JSON array of ${validCount} strings.
Example: ["Review text 1...", "Review text 2...", "Review text 3..."]
Do NOT wrap in markdown codeblocks (no \`\`\`json). Do NOT add explanations or intro text.`;

  const userPrompt = `Generate ${validCount} authentic 5-star reviews for "${businessName}" (${businessType}) incorporating keywords: ${kwList} in language: ${language}.`;

  if (apiKey) {
    try {
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${targetModel}:generateContent?key=${apiKey}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [
              {
                role: "user",
                parts: [{ text: `${systemPrompt}\n\n${userPrompt}` }],
              },
            ],
            generationConfig: {
              temperature: 0.8,
              maxOutputTokens: 1200,
            },
          }),
        }
      );

      if (response.ok) {
        const data = await response.json();
        const candidateText = data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();

        if (candidateText) {
          const cleaned = candidateText
            .replace(/^```json\s*/i, "")
            .replace(/^```\s*/i, "")
            .replace(/```$/i, "")
            .trim();

          try {
            let textToParse = cleaned;
            if (!textToParse.endsWith("}") && !textToParse.endsWith("]")) {
              const lastBrace = textToParse.lastIndexOf("}");
              if (lastBrace > 0) {
                textToParse = textToParse.slice(0, lastBrace + 1);
              }
            }

            let parsed: any;
            try {
              parsed = JSON.parse(textToParse);
            } catch {
              parsed = JSON.parse(cleaned);
            }
            if (Array.isArray(parsed) && parsed.length > 0) {
              return parsed.map((item) => String(item).trim()).filter((s) => s.length > 0);
            }
          } catch {
            // Fallback line-by-line parsing if JSON parse had a trailing comma
            const lines = candidateText
              .split("\n")
              .map((l: string) => l.replace(/^[\d+.\-*"]\s*/, "").replace(/["\],]+$/, "").trim())
              .filter((l: string) => l.length > 15);
            if (lines.length > 0) {
              return lines.slice(0, validCount);
            }
          }
        }
      } else {
        console.warn(`Gemini API returned status ${response.status}`);
      }
    } catch (err) {
      console.warn("Gemini dynamic review generation failed, falling back to industry engine:", err);
    }
  }

  // Fallback to industry-grounded permutation engine
  return generateReviewSentences({
    keywords: cleanKeywords,
    businessType,
    language: (language.toUpperCase() as SupportedLanguage) || "EN",
    tone: (tone as any) || "CASUAL",
    count: validCount,
  });
}

// ─── Heuristic Fallbacks ──────────────────────────────────

function generateHeuristicReviewReply(params: {
  rating: number;
  reviewerName: string;
  comment: string;
  businessName: string;
  brandTone: GeminiTone;
  replyLength?: GeminiReplyLength | string;
}): string {
  const { rating, reviewerName, comment, businessName, brandTone, replyLength = "2_SENTENCES" } = params;
  const name = reviewerName && reviewerName !== "A Google User" ? reviewerName : "valued guest";
  const lower = (comment || "").toLowerCase();

  const pick = (options: string[]) => options[Math.floor(Math.random() * options.length)];

  if (rating >= 4) {
    if (replyLength === "1_SENTENCE" || brandTone === "SHORT") {
      return pick([
        `Thank you so much for the wonderful 5-star review and for supporting ${businessName}, ${name}!`,
        `We are thrilled you had such a great experience with us at ${businessName}, ${name}—thank you for the 5 stars!`,
        `Huge thanks for the 5-star rating, ${name}; we truly appreciate your support for ${businessName}!`,
      ]);
    }

    if (brandTone === "SOFT") {
      return pick([
        `Thank you so much for your kind words and for visiting ${businessName}, ${name}. Our team is truly humbled and grateful for your support, and we look forward to serving you again soon!`,
        `Dear ${name}, we are deeply touched by your thoughtful review. Thank you for your continued trust in ${businessName}, and we hope to welcome you back very soon.`,
        `We sincerely appreciate your heartfelt feedback, ${name}. Serving you at ${businessName} is always our joy, and our entire crew is grateful for your kindness!`,
      ]);
    }

    if (brandTone === "ENTHUSIASTIC") {
      return pick([
        `Awesome! Thank you so much for the fantastic 5-star review, ${name}! We love having you at ${businessName} and can't wait to see you for your next visit!`,
        `Woohoo! You just made our whole team's day, ${name}! Thank you for the incredible love and support for ${businessName}—see you again soon!`,
        `Thank you so much for the stellar review, ${name}! We're beyond excited that you had a blast at ${businessName}!`,
      ]);
    }

    if (brandTone === "PROFESSIONAL") {
      return pick([
        `Dear ${name}, thank you for taking the time to share your positive experience at ${businessName}. Our team is committed to maintaining the highest standard of service and hospitality, and we truly appreciate your patronage.`,
        `Dear ${name}, we appreciate you sharing your positive rating with our business. Excellence and reliability remain our priority at ${businessName}, and we look forward to assisting you on future visits.`,
        `Thank you for your valuable feedback and recommendation, ${name}. It is our pleasure to deliver quality service at ${businessName}, and we look forward to serving you again.`,
      ]);
    }

    if (brandTone === "LUXURY") {
      return pick([
        `It was our utmost pleasure hosting you at ${businessName}, ${name}. Thank you for your generous praise; our team is dedicated to curating memorable moments, and we eagerly await your next visit.`,
        `Dear ${name}, thank you for your esteemed review. It is an honor to exceed your expectations at ${businessName}, and we remain devoted to delivering an exemplary standard of care.`,
      ]);
    }

    // WARM / CASUAL
    let highlight = "your kind words";
    if (lower.includes("sports") || lower.includes("turf") || lower.includes("bat") || lower.includes("ball") || lower.includes("ground") || lower.includes("shop")) {
      highlight = "shopping and playing with us";
    } else if (lower.includes("food") || lower.includes("dish") || lower.includes("croissant") || lower.includes("coffee")) {
      highlight = "your compliments on our culinary offerings";
    } else if (lower.includes("staff") || lower.includes("service")) {
      highlight = "recognizing our dedicated team";
    }

    return pick([
      `Hi ${name}! Thank you so much for the 5-star review! We are delighted that you enjoyed ${highlight} at ${businessName}. Your support means the world to our local crew, and we can't wait to see you again soon!`,
      `Hey ${name}, thank you for the wonderful 5-star feedback! Hearing that you had such a great time with ${highlight} at ${businessName} brings a smile to all of us. Looking forward to welcoming you back!`,
      `Hi ${name}! Thanks a ton for stopping by ${businessName} and sharing your experience. We truly appreciate your support and can’t wait to have you back with us soon!`,
    ]);
  }

  // 1 to 3 stars
  return pick([
    `Hi ${name}, thank you for bringing this to our attention. We are sincerely sorry that your recent visit to ${businessName} did not reflect the quality and care we strive to provide. We take feedback seriously and would appreciate the opportunity to make things right—please reach out to our management team directly so we can look into this for you.`,
    `Dear ${name}, we apologize that your experience at ${businessName} fell short of expectations. Your satisfaction is our priority, and we would welcome the chance to speak with you directly to address your concerns and make amends.`,
  ]);
}

function generateHeuristicQAAnswer(params: {
  question: string;
  businessName: string;
  knowledgeBase: string;
  escalationPhone: string;
}): string {
  const q = params.question.toLowerCase();
  const kb = params.knowledgeBase.toLowerCase();

  if (q.includes("park") || q.includes("valet")) {
    if (kb.includes("valet") || kb.includes("parking")) {
      return `Yes! We offer convenient parking for our customers. Please check with our front desk upon arrival for direct assistance.`;
    }
    return `Street and nearby public parking are available around ${params.businessName}. Feel free to call us at ${params.escalationPhone || "our front desk"} if you need exact directions!`;
  }

  if (q.includes("vegan") || q.includes("vegetarian") || q.includes("gluten") || q.includes("halal")) {
    return `Yes! ${params.businessName} features dietary-friendly options clearly marked on our live menu. Our staff is always happy to accommodate special dietary preferences.`;
  }

  if (q.includes("pet") || q.includes("dog")) {
    return `Well-behaved pets and service animals are welcome in our outdoor seating section! Fresh water bowls are happily provided on request.`;
  }

  if (q.includes("reserv") || q.includes("book") || q.includes("table")) {
    return `We warmly accept walk-ins throughout the day, and recommend table reservations for large groups or weekend evenings. You can reach us directly at ${params.escalationPhone || "our reception"} to reserve.`;
  }

  return `Thank you for asking! We're open and excited to assist you at ${params.businessName}. Please feel free to give us a call at ${params.escalationPhone || "our main number"} for any immediate questions!`;
}

// ─── Location & Trending Keywords Intelligence ─────────────

export interface LocationKeywordSuggestion {
  keyword: string;
  type: "TRENDING" | "LOCAL_GEO" | "HIGH_INTENT";
  tag: string;
  searchIntent: string;
}

export interface GenerateLocationKeywordsParams {
  businessName: string;
  businessType?: string | null;
  location?: string | null;
  services?: string | null;
  existingKeywords?: string[];
  apiKey?: string | null;
  model?: string;
}

/**
 * Generate high-converting location-wise and city trending keywords using Gemini
 */
export async function generateLocationTrendingKeywords(
  params: GenerateLocationKeywordsParams
): Promise<LocationKeywordSuggestion[]> {
  const {
    businessName,
    businessType = "Business",
    location = "",
    services = "",
    existingKeywords = [],
    apiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY,
    model = DEFAULT_GEMINI_MODEL,
  } = params;

  const targetModel = normalizeGeminiModel(model);
  const cleanExisting = (existingKeywords || []).map((k) => k.trim().toLowerCase()).filter(Boolean);
  const locStr = location?.trim() || "Local Area";

  const systemPrompt = `You are an elite Local SEO & Google Search Trends specialist.
Your task is to analyze the business, its specific service location/city, and category to generate 12 to 16 high-impact local search keywords.

FOCUS AREAS:
1. "TRENDING": Trending searches, seasonal spikes, event/tournament queries, and high-velocity searches around the city/district.
2. "LOCAL_GEO": Specific geo-targeted keywords combining the service/trade with the locality, neighboring towns, transit corridors, and landmarks.
3. "HIGH_INTENT": High-conversion search queries where customers are actively looking to book, buy, visit, or hire immediately ("near me", "price", "booking", "open now", "best").

CRITICAL RULES:
- Keywords must be realistic queries that real local customers type into Google Maps & Google Search.
- Do NOT repeat existing keywords: [${cleanExisting.join(", ")}].
- Return ONLY a valid JSON array of objects with keys:
  - "keyword": lowercase string
  - "type": "TRENDING" | "LOCAL_GEO" | "HIGH_INTENT"
  - "tag": short badge string with an emoji (e.g. "🔥 Trending in City", "📍 Locality", "⚡ High Intent")
  - "searchIntent": brief explanation of customer search behavior (under 8 words)
Do not include markdown codeblocks or text outside the JSON array.`;

  const userPrompt = `Business: "${businessName}"
Category / Trade: "${businessType}"
Service Location / Area: "${locStr}"
${services ? `Services & Specialties: "${services}"` : ""}
Existing Keywords to avoid duplicates: [${cleanExisting.join(", ")}]`;

  if (apiKey) {
    const modelsToTry = [
      "gemini-3.5-flash-lite",
      targetModel,
      "gemini-3.1-flash-lite",
      "gemini-3.5-flash",
    ].filter((m, idx, arr) => arr.indexOf(m) === idx);

    for (const activeModel of modelsToTry) {
      try {
        const response = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${activeModel}:generateContent?key=${apiKey}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              contents: [{ role: "user", parts: [{ text: `${systemPrompt}\n\n${userPrompt}` }] }],
              generationConfig: {
                maxOutputTokens: 4500,
                temperature: 0.6,
              },
            }),
          }
        );

        if (response.ok) {
          const data = await response.json();
          const rawText = data?.candidates?.[0]?.content?.parts?.find((p: any) => p.text)?.text;
          if (rawText) {
            let cleaned = rawText.trim();
            if (cleaned.startsWith("```json")) cleaned = cleaned.slice(7);
            if (cleaned.startsWith("```")) cleaned = cleaned.slice(3);
            if (cleaned.endsWith("```")) cleaned = cleaned.slice(0, -3);
            cleaned = cleaned.trim();

            let textToParse = cleaned;
            if (!textToParse.endsWith("}") && !textToParse.endsWith("]")) {
              const lastBrace = textToParse.lastIndexOf("}");
              if (lastBrace > 0) {
                textToParse = textToParse.slice(0, lastBrace + 1);
              }
            }

            let parsed: any;
            try {
              parsed = JSON.parse(textToParse);
            } catch {
              parsed = JSON.parse(cleaned);
            }
            if (Array.isArray(parsed) && parsed.length > 0) {
              return parsed.map((item: any) => ({
                keyword: String(item.keyword || "").trim().toLowerCase(),
                type: (item.type === "TRENDING" || item.type === "LOCAL_GEO" || item.type === "HIGH_INTENT")
                  ? item.type
                  : "LOCAL_GEO",
                tag: String(item.tag || "📍 Local SEO"),
                searchIntent: String(item.searchIntent || "Local customer search"),
              })).filter((item: LocationKeywordSuggestion) => item.keyword.length > 2 && !cleanExisting.includes(item.keyword));
            }
          }
        }
      } catch (err) {
        console.warn(`Location keyword generation error (${activeModel}):`, err);
      }
    }
  }

  // Heuristic Grounded Fallback
  return generateHeuristicLocationKeywords({
    businessName,
    businessType: businessType || "Business",
    location: locStr,
    cleanExisting,
  });
}

function generateHeuristicLocationKeywords(params: {
  businessName: string;
  businessType: string;
  location: string;
  cleanExisting: string[];
}): LocationKeywordSuggestion[] {
  const { businessType, location, cleanExisting } = params;
  const loc = location.split(",")[0].trim().toLowerCase();
  const type = businessType.toLowerCase();

  const base: LocationKeywordSuggestion[] = [
    {
      keyword: `best ${type} in ${loc}`,
      type: "HIGH_INTENT",
      tag: "⚡ High Intent",
      searchIntent: "customers looking for top-rated option",
    },
    {
      keyword: `${type} near me`,
      type: "HIGH_INTENT",
      tag: "⚡ Near Me",
      searchIntent: "immediate local proximity search",
    },
    {
      keyword: `trending ${type} spots ${loc}`,
      type: "TRENDING",
      tag: "🔥 Trending in City",
      searchIntent: "popular buzz and discovery searches",
    },
    {
      keyword: `${type} booking in ${loc}`,
      type: "HIGH_INTENT",
      tag: "⚡ Booking Intent",
      searchIntent: "customers ready to book a slot or service",
    },
    {
      keyword: `top rated ${type} around ${loc}`,
      type: "LOCAL_GEO",
      tag: "📍 Locality",
      searchIntent: "geo-targeted neighborhood discovery",
    },
    {
      keyword: `${type} prices in ${loc}`,
      type: "HIGH_INTENT",
      tag: "⚡ Price Comparison",
      searchIntent: "evaluating pricing and rates",
    },
    {
      keyword: `weekend ${type} ${loc}`,
      type: "TRENDING",
      tag: "🔥 Seasonal Spike",
      searchIntent: "high weekend activity searches",
    },
  ];

  return base.filter((b) => !cleanExisting.includes(b.keyword));
}
