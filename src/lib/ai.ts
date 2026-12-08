export type AiProviderKind = "gemini" | "openai" | "builtin";

export interface AiProviderStatus {
  provider: AiProviderKind;
  externalConfigured: boolean;
  model: string;
  keyFormat?: "vertex_express" | "ai_studio" | "openai" | "builtin";
}

function getCleanEnv(name: string): string {
  return (process.env[name] || "").trim().replace(/^["']|["']$/g, "").trim();
}

export function getGeminiApiKey(): string {
  return (
    getCleanEnv("GEMINI_API_KEY") ||
    getCleanEnv("GOOGLE_GENERATIVE_AI_API_KEY") ||
    getCleanEnv("GOOGLE_API_KEY")
  );
}

export function buildGeminiEndpoint(model: string, apiKey: string): string {
  const encodedModel = encodeURIComponent(model);
  if (apiKey.startsWith("AQ.")) {
    return `https://aiplatform.googleapis.com/v1/publishers/google/models/${encodedModel}:generateContent`;
  }
  return `https://generativelanguage.googleapis.com/v1beta/models/${encodedModel}:generateContent`;
}

function parseJsonResponse<T>(rawText: string | undefined): T | null {
  if (!rawText) return null;
  const cleaned = rawText
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    return null;
  }
}

export function getAiProviderStatus(): AiProviderStatus {
  const geminiKey = getGeminiApiKey();
  if (geminiKey) {
    return {
      provider: "gemini",
      externalConfigured: true,
      model: getCleanEnv("GEMINI_MODEL") || "gemini-2.5-flash",
      keyFormat: geminiKey.startsWith("AQ.") ? "vertex_express" : "ai_studio",
    };
  }
  const openAiKey = getCleanEnv("OPENAI_API_KEY");
  if (openAiKey) {
    return {
      provider: "openai",
      externalConfigured: true,
      model: getCleanEnv("OPENAI_MODEL") || "gpt-4o-mini",
      keyFormat: "openai",
    };
  }
  return {
    provider: "builtin",
    externalConfigured: false,
    model: "ticketprom-kenya-nlp-v1",
    keyFormat: "builtin",
  };
}

/**
 * Tests the active AI provider (Gemini / Vertex Express or OpenAI) without leaking secrets.
 */
export async function testAiConnection(): Promise<{
  ok: boolean;
  provider: AiProviderKind;
  model: string;
  keyFormat?: string;
  latencyMs: number;
  error?: string;
}> {
  const startedAt = Date.now();
  const status = getAiProviderStatus();
  if (!status.externalConfigured) {
    return {
      ok: true,
      provider: "builtin",
      model: status.model,
      keyFormat: status.keyFormat,
      latencyMs: Date.now() - startedAt,
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    if (status.provider === "gemini") {
      const apiKey = getGeminiApiKey();
      const endpoint = buildGeminiEndpoint(status.model, apiKey);
      const res = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey,
        },
        signal: controller.signal,
        body: JSON.stringify({
          contents: [{ role: "user", parts: [{ text: 'Return {"ok":true}' }] }],
          generationConfig: {
            responseMimeType: "application/json",
            temperature: 0,
          },
        }),
      });
      if (!res.ok) {
        const errBody = await res.text().catch(() => "");
        return {
          ok: false,
          provider: "gemini",
          model: status.model,
          keyFormat: status.keyFormat,
          latencyMs: Date.now() - startedAt,
          error: `Gemini HTTP ${res.status}${errBody ? `: ${errBody.slice(0, 160)}` : ""}`,
        };
      }
      return {
        ok: true,
        provider: "gemini",
        model: status.model,
        keyFormat: status.keyFormat,
        latencyMs: Date.now() - startedAt,
      };
    }

    const apiKey = getCleanEnv("OPENAI_API_KEY");
    const res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      signal: controller.signal,
      body: JSON.stringify({
        model: status.model,
        messages: [{ role: "user", content: 'Reply with {"ok":true}' }],
        response_format: { type: "json_object" },
      }),
    });
    if (!res.ok) {
      return {
        ok: false,
        provider: "openai",
        model: status.model,
        keyFormat: status.keyFormat,
        latencyMs: Date.now() - startedAt,
        error: `OpenAI HTTP ${res.status}`,
      };
    }
    return {
      ok: true,
      provider: "openai",
      model: status.model,
      keyFormat: status.keyFormat,
      latencyMs: Date.now() - startedAt,
    };
  } catch (err) {
    return {
      ok: false,
      provider: status.provider,
      model: status.model,
      keyFormat: status.keyFormat,
      latencyMs: Date.now() - startedAt,
      error: err instanceof Error ? err.message : "AI connectivity check failed",
    };
  } finally {
    clearTimeout(timer);
  }
}

async function callStructuredLLM<T>(params: {
  systemPrompt: string;
  userPrompt: string;
}): Promise<T | null> {
  const status = getAiProviderStatus();
  if (!status.externalConfigured) return null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);

  try {
    if (status.provider === "gemini") {
      const apiKey = getGeminiApiKey();
      const endpoint = buildGeminiEndpoint(status.model, apiKey);
      const res = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey,
        },
        signal: controller.signal,
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: params.systemPrompt }] },
          contents: [{ role: "user", parts: [{ text: params.userPrompt }] }],
          generationConfig: {
            responseMimeType: "application/json",
            temperature: 0.35,
          },
        }),
      });
      if (!res.ok) return null;
      const json = (await res.json()) as {
        candidates?: Array<{
          content?: { parts?: Array<{ text?: string }> };
        }>;
      };
      const rawText = json?.candidates?.[0]?.content?.parts?.[0]?.text;
      return parseJsonResponse<T>(rawText);
    }

    if (status.provider === "openai") {
      const apiKey = getCleanEnv("OPENAI_API_KEY");
      const res = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        signal: controller.signal,
        body: JSON.stringify({
          model: status.model,
          temperature: 0.35,
          response_format: { type: "json_object" },
          messages: [
            { role: "system", content: params.systemPrompt },
            { role: "user", content: params.userPrompt },
          ],
        }),
      });
      if (!res.ok) return null;
      const json = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const rawText = json?.choices?.[0]?.message?.content;
      if (!rawText) return null;
      return JSON.parse(rawText) as T;
    }

    return null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export interface DiscoverEventCandidate {
  id: string;
  slug?: string;
  title: string;
  category: string;
  description?: string;
  venue: string;
  county: string;
  starts_at: string;
  event_format?: string;
  min_price_kes?: number;
  remaining_tickets?: number;
  tags?: string[];
  featured?: boolean;
}

export interface AiDiscoverResult {
  provider: AiProviderKind;
  summary: string;
  extractedFilters: {
    county?: string;
    category?: string;
    maxPriceKes?: number;
    dateWindow?: "all" | "weekend" | "week" | "month";
    freeOnly?: boolean;
  };
  matches: Array<{
    eventId: string;
    score: number;
    reason: string;
  }>;
}

const COUNTY_KEYWORDS: Record<string, string[]> = {
  Nairobi: ["nairobi", "westlands", "kilimani", "karen", "cbd", "lavington", "kileleshwa", "ngong", "ruaka", "langata"],
  Mombasa: ["mombasa", "nyali", "bamburi", "coast", "pwani"],
  Kwale: ["diani", "ukunda", "kwale"],
  Nakuru: ["nakuru", "naivasha", "rift"],
  Kisumu: ["kisumu", "lakeside", "winam"],
  "Uasin Gishu": ["eldoret", "uasin gishu"],
  Laikipia: ["nanyuki", "laikipia"],
  Kiambu: ["kiambu", "thika", "tigoni", "limuru"],
  Online: ["online", "virtual", "livestream", "zoom", "stream", "webinar"],
};

const CATEGORY_HINTS: Array<{ keywords: string[]; category: string }> = [
  { keywords: ["music", "concert", "jazz", "afrobeats", "amapiano", "live band", "gig"], category: "Music" },
  { keywords: ["festival", "fest", "weekender", "carnival"], category: "Festival" },
  { keywords: ["party", "parties", "day party", "brunch party", "rave"], category: "Parties" },
  { keywords: ["dj", "club", "nightlife", "afterparty", "westlands night", "kilimani night"], category: "Nightlife" },
  { keywords: ["tech", "startup", "founder", "ai", "developer", "code", "hackathon", "saas", "fintech", "pitch", "conference", "business", "summit", "summit"], category: "Conference" },
  { keywords: ["comedy", "standup", "laugh", "improv"], category: "Comedy" },
  { keywords: ["sport", "run", "marathon", "fitness", "yoga", "wellness", "hike", "trail", "cycling", "football", "rugby", "golf"], category: "Sports" },
  { keywords: ["food", "brunch", "wine", "drink", "tasting", "culinary", "bbq", "nyama", "coffee", "art", "gallery", "culture", "film", "fashion"], category: "Food and culture" },
  { keywords: ["online", "virtual", "livestream", "webinar", "zoom"], category: "Online" },
];

function parseQuerySignals(query: string) {
  const q = query.toLowerCase();

  let county: string | undefined;
  for (const [countyName, terms] of Object.entries(COUNTY_KEYWORDS)) {
    if (terms.some((t) => q.includes(t))) {
      county = countyName;
      break;
    }
  }

  let category: string | undefined;
  for (const group of CATEGORY_HINTS) {
    if (group.keywords.some((kw) => q.includes(kw))) {
      category = group.category;
      break;
    }
  }

  let freeOnly = /\bfree\b|\bno charge\b|\brsvp\b|\b0\s*kes\b/.test(q);
  let maxPriceKes: number | undefined;
  const priceMatch = q.match(/(?:under|below|max|less than|<=?)\s*(?:kes|ksh)?\s*(\d{2,6})\b/i);
  if (priceMatch) {
    maxPriceKes = Number(priceMatch[1]);
    if (maxPriceKes === 0) freeOnly = true;
  } else if (/\bcheap\b|\bbudget\b|\baffordable\b/.test(q)) {
    maxPriceKes = 1500;
  }

  let dateWindow: "all" | "weekend" | "week" | "month" = "all";
  if (/\bweekend\b|\bfriday\b|\bsaturday\b|\bsunday\b|\btonight\b/.test(q)) {
    dateWindow = "weekend";
  } else if (/\bthis week\b|\bweek\b|\btoday\b|\btomorrow\b/.test(q)) {
    dateWindow = "week";
  } else if (/\bthis month\b|\bmonth\b/.test(q)) {
    dateWindow = "month";
  }

  const stopWords = new Set([
    "the", "and", "for", "with", "this", "that", "near", "around", "under", "below",
    "events", "event", "tickets", "passes", "find", "show", "good", "best", "kes", "ksh",
    "looking", "want", "tonight", "weekend", "month", "week", "in", "on", "at", "to", "a",
  ]);
  const tokens = q
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 2 && !stopWords.has(w));

  return { county, category, freeOnly, maxPriceKes, dateWindow, tokens };
}

function heuristicDiscover(
  query: string,
  events: DiscoverEventCandidate[]
): AiDiscoverResult {
  const signals = parseQuerySignals(query);
  const now = Date.now();
  const oneWeek = now + 7 * 86_400_000;
  const oneMonth = now + 30 * 86_400_000;

  const scored = events
    .map((ev) => {
      let score = 20;
      const reasons: string[] = [];
      const hay = `${ev.title} ${ev.category} ${ev.description || ""} ${ev.venue} ${ev.county} ${(ev.tags || []).join(" ")}`.toLowerCase();

      if (signals.county) {
        if (signals.county === "Online" && ev.event_format === "online") {
          score += 32;
          reasons.push("Online access");
        } else if (
          ev.county.toLowerCase().includes(signals.county.toLowerCase()) ||
          ev.venue.toLowerCase().includes(signals.county.toLowerCase())
        ) {
          score += 30;
          reasons.push(`${ev.county}`);
        } else {
          score -= 12;
        }
      }

      if (signals.category) {
        const firstWord = signals.category.split(" ")[0].toLowerCase();
        if (ev.category.toLowerCase().includes(firstWord)) {
          score += 24;
          reasons.push(ev.category);
        }
      }

      const price = Number(ev.min_price_kes ?? 0);
      if (signals.freeOnly) {
        if (price === 0) {
          score += 28;
          reasons.push("Free entry");
        } else {
          score -= 25;
        }
      } else if (typeof signals.maxPriceKes === "number") {
        if (price <= signals.maxPriceKes) {
          score += 20;
          reasons.push(price === 0 ? "Free entry" : `From KES ${price.toLocaleString()}`);
        } else {
          score -= 18;
        }
      }

      const ts = new Date(ev.starts_at).getTime();
      if (!Number.isNaN(ts)) {
        const day = new Date(ts).getDay();
        const isWeekend = day === 0 || day === 5 || day === 6;
        if (signals.dateWindow === "weekend" && isWeekend && ts >= now - 86_400_000) {
          score += 18;
          reasons.push("Weekend date");
        } else if (signals.dateWindow === "week" && ts >= now && ts <= oneWeek) {
          score += 16;
          reasons.push("This week");
        } else if (signals.dateWindow === "month" && ts >= now && ts <= oneMonth) {
          score += 12;
        }
      }

      let tokenHits = 0;
      for (const tok of signals.tokens) {
        if (hay.includes(tok)) tokenHits += 1;
      }
      if (tokenHits > 0) {
        score += Math.min(35, tokenHits * 12);
        if (reasons.length === 0) reasons.push(`Matches "${query.trim()}"`);
      }

      if (ev.featured) score += 4;
      if ((ev.remaining_tickets ?? 1) <= 0) score -= 20;

      return {
        eventId: ev.id,
        score: Math.max(0, Math.min(100, Math.round(score))),
        reason:
          reasons.slice(0, 3).join(" • ") ||
          `${ev.venue}, ${ev.county}`,
        tokenHits,
      };
    })
    .filter((item) => item.score >= 30 || item.tokenHits > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 8)
    .map(({ eventId, score, reason }) => ({ eventId, score, reason }));

  const parts: string[] = [];
  if (signals.category) parts.push(signals.category);
  if (signals.county) parts.push(`in ${signals.county}`);
  if (signals.freeOnly) parts.push("free entry");
  else if (signals.maxPriceKes) parts.push(`under KES ${signals.maxPriceKes.toLocaleString()}`);
  if (signals.dateWindow === "weekend") parts.push("for the weekend");

  const summary =
    scored.length > 0
      ? `Found ${scored.length} best-fit pick${scored.length === 1 ? "" : "s"}${
          parts.length ? ` matching ${parts.join(" • ")}` : ""
        }.`
      : "No exact AI match found — try widening location, date, or budget.";

  return {
    provider: "builtin",
    summary,
    extractedFilters: {
      county: signals.county,
      category: signals.category,
      maxPriceKes: signals.maxPriceKes,
      dateWindow: signals.dateWindow,
      freeOnly: signals.freeOnly || undefined,
    },
    matches: scored,
  };
}

/**
 * Smart natural-language event discovery combining Gemini/OpenAI (when configured)
 * with a deterministic Kenyan-event NLP scorer.
 */
export async function discoverEventsWithAI(
  query: string,
  events: DiscoverEventCandidate[]
): Promise<AiDiscoverResult> {
  const baseline = heuristicDiscover(query, events);
  const status = getAiProviderStatus();
  if (!status.externalConfigured || events.length === 0) {
    return baseline;
  }

  const candidateIds = new Set(events.map((e) => e.id));
  const compactEvents = events.slice(0, 24).map((e) => ({
    id: e.id,
    title: e.title,
    category: e.category,
    county: e.county,
    venue: e.venue,
    starts_at: e.starts_at,
    format: e.event_format || "in_person",
    min_price_kes: e.min_price_kes ?? 0,
    remaining_tickets: e.remaining_tickets ?? 0,
    summary: (e.description || "").slice(0, 140),
  }));

  const llm = await callStructuredLLM<{
    summary?: string;
    extractedFilters?: AiDiscoverResult["extractedFilters"];
    matches?: Array<{ eventId: string; score: number; reason: string }>;
  }>({
    systemPrompt:
      "You are the TicketProm Kenya event concierge. Match user search intent (locations in Kenya, vibes, price in KES, date window) against the provided events JSON. Return strictly valid JSON with keys: summary (1 short sentence), extractedFilters ({ county, category, maxPriceKes, dateWindow, freeOnly }), matches (array of up to 8 objects with eventId from the input, score 0-100, and concise reason under 60 chars).",
    userPrompt: JSON.stringify({ query, events: compactEvents }),
  });

  if (!llm || !Array.isArray(llm.matches)) {
    return baseline;
  }

  const validMatches = llm.matches
    .filter((m) => m && typeof m.eventId === "string" && candidateIds.has(m.eventId))
    .slice(0, 8)
    .map((m) => ({
      eventId: m.eventId,
      score: Math.max(0, Math.min(100, Math.round(Number(m.score) || 70))),
      reason: String(m.reason || "Recommended match").slice(0, 90),
    }));

  if (validMatches.length === 0) {
    return baseline;
  }

  return {
    provider: status.provider,
    summary: String(llm.summary || baseline.summary).slice(0, 220),
    extractedFilters: llm.extractedFilters || baseline.extractedFilters,
    matches: validMatches,
  };
}

export interface EventCopilotInput {
  prompt?: string;
  title?: string;
  category?: string;
  county?: string;
  venue?: string;
  startsAt?: string;
  eventFormat?: "in_person" | "online" | "hybrid";
  notes?: string;
  priceHintKes?: number;
}

export interface EventCopilotDraft {
  provider: AiProviderKind;
  title: string;
  slug: string;
  category: string;
  county: string;
  venue: string;
  eventFormat: "in_person" | "online" | "hybrid";
  startsAt: string;
  endsAt: string;
  description: string;
  highlights: string[];
  faqs: Array<{ question: string; answer: string }>;
  gateInstructions: string;
  suggestedTiers: Array<{
    name: string;
    price_kes: number;
    compare_at_price_kes: number | null;
    badge_text: string;
    capacity: number;
  }>;
  promoCaption: string;
}

function slugifyEventTitle(raw: string): string {
  const base = raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  return base || `ticketprom-event-${Date.now().toString(36).slice(-4)}`;
}

function inferCategoryFromText(text: string): string {
  const lower = text.toLowerCase();
  if (/(fest|carnival|weekender|blankets|koroga|sol fest)/.test(lower)) return "Festival";
  if (/(conf|summit|tech|forum|hackathon|symposium|expo|workshop|masterclass)/.test(lower)) return "Conference";
  if (/(comedy|standup|stand-up|improv|laugh|churchill)/.test(lower)) return "Comedy";
  if (/(marathon|run|rugby|football|soccer|padel|golf|tournament|fitness|match|boxing)/.test(lower)) return "Sports";
  if (/(nightlife|club|dj|amapiano|afrohouse|afro-house|techno|rave|afterparty)/.test(lower)) return "Nightlife";
  if (/(party|parties|brunch|rooftop|poolside|day party|mixer|sunset)/.test(lower)) return "Parties";
  if (/(food|culture|culinary|wine|tasting|nyama|art|gallery|film|theatre)/.test(lower)) return "Food and culture";
  if (/(bus|shuttle|transfer|transport|sgr|safari)/.test(lower)) return "Transport";
  if (/(webinar|livestream|virtual|online|zoom)/.test(lower)) return "Online";
  return "Music";
}

function inferCountyAndCity(text: string): { county: string; cityLabel: string } {
  const lower = text.toLowerCase();
  if (lower.includes("diani") || lower.includes("ukunda") || lower.includes("kwale")) {
    return { county: "Kwale", cityLabel: "Diani" };
  }
  if (lower.includes("mombasa") || lower.includes("nyali") || lower.includes("bamburi")) {
    return { county: "Mombasa", cityLabel: "Mombasa" };
  }
  if (lower.includes("nakuru") || lower.includes("naivasha")) {
    return { county: "Nakuru", cityLabel: lower.includes("naivasha") ? "Naivasha" : "Nakuru" };
  }
  if (lower.includes("kisumu")) {
    return { county: "Kisumu", cityLabel: "Kisumu" };
  }
  if (lower.includes("eldoret") || lower.includes("uasin gishu")) {
    return { county: "Uasin Gishu", cityLabel: "Eldoret" };
  }
  if (lower.includes("kilifi") || lower.includes("watamu") || lower.includes("malindi")) {
    return { county: "Kilifi", cityLabel: "Kilifi" };
  }
  if (lower.includes("kiambu") || lower.includes("ruiru") || lower.includes("thika") || lower.includes("tigoni")) {
    return { county: "Kiambu", cityLabel: "Kiambu" };
  }
  return { county: "Nairobi", cityLabel: "Nairobi" };
}

function inferDefaultSchedule(promptText: string, providedStartsAt?: string): { startsAt: string; endsAt: string } {
  const toLocalIso = (d: Date) => {
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  };

  if (providedStartsAt && !Number.isNaN(new Date(providedStartsAt).getTime())) {
    const start = new Date(providedStartsAt);
    const end = new Date(start.getTime() + 5 * 60 * 60 * 1000);
    return { startsAt: toLocalIso(start), endsAt: toLocalIso(end) };
  }

  const lower = promptText.toLowerCase();
  const base = new Date();
  let targetDay = 6; // Saturday default
  if (lower.includes("friday")) targetDay = 5;
  else if (lower.includes("sunday")) targetDay = 0;
  else if (lower.includes("thursday")) targetDay = 4;

  const delta = (targetDay - base.getDay() + 7) % 7 || 7;
  base.setDate(base.getDate() + delta);

  let hour = 19;
  if (/(brunch|sunset|afternoon|day|rooftop)/.test(lower)) hour = 15;
  if (/(conference|summit|workshop|marathon|morning)/.test(lower)) hour = 9;
  base.setHours(hour, 0, 0, 0);

  const end = new Date(base.getTime() + 5 * 60 * 60 * 1000);
  return { startsAt: toLocalIso(base), endsAt: toLocalIso(end) };
}

function extractTitleFromPrompt(prompt: string): string {
  const cleaned = prompt
    .replace(/\b(create|make|add|generate|launch|event for)\b/gi, "")
    .replace(/\b(tickets?|early bird|advance|vip|kes|ksh)\b.*$/i, "")
    .replace(/\b(next|this)\s+(monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b.*$/i, "")
    .replace(/\s+at\s+[^,]+.*$/i, "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^[,.\-:\s]+|[,.\-:\s]+$/g, "");

  if (cleaned.length >= 4) {
    return cleaned
      .slice(0, 72)
      .replace(/\b[a-z]/g, (c) => c.toUpperCase());
  }
  return "Nairobi Live Experience";
}

function heuristicEventDraft(input: EventCopilotInput): EventCopilotDraft {
  const promptText = (input.prompt || input.notes || input.title || "").trim();
  const inferredTitle =
    (input.title || "").trim() || extractTitleFromPrompt(promptText) || "Upcoming Kenya Experience";
  const category = (input.category || "").trim() || inferCategoryFromText(`${inferredTitle} ${promptText}`);
  const countyInfo = inferCountyAndCity(`${input.county || ""} ${input.venue || ""} ${promptText}`);
  const county = (input.county || "").trim() || countyInfo.county;

  const venueMatch = promptText.match(/\bat\s+([A-Za-z0-9 '&.-]{3,42}?)(?:,|\.| next\b| this\b| on\b| from\b| tickets?\b| early\b| vip\b| kes\b|$)/i);
  const venue =
    (input.venue || "").trim() ||
    (venueMatch?.[1]?.trim() ? venueMatch[1].trim() : `${countyInfo.cityLabel} Premier Venue`);

  const inferredFormat: "in_person" | "online" | "hybrid" =
    input.eventFormat ||
    (/\bhybrid\b/i.test(promptText)
      ? "hybrid"
      : /\b(online|webinar|livestream|virtual)\b/i.test(promptText)
      ? "online"
      : "in_person");

  const isOnline = inferredFormat === "online";
  const isHybrid = inferredFormat === "hybrid";

  const priceMatches = Array.from(promptText.matchAll(/\b(\d{3,6})\b/g)).map((m) => Number(m[1]));
  const lowestPromptPrice =
    priceMatches.length > 0 ? Math.min(...priceMatches.filter((n) => n >= 100 && n <= 250000)) : NaN;
  const freeMentioned = /\bfree\b/i.test(promptText);

  const basePrice =
    typeof input.priceHintKes === "number" && input.priceHintKes >= 0
      ? Math.round(input.priceHintKes)
      : freeMentioned
      ? 0
      : Number.isFinite(lowestPromptPrice)
      ? Math.round(lowestPromptPrice)
      : category === "Conference"
      ? 2000
      : category === "Sports"
      ? 1200
      : 1500;

  const isFree = basePrice === 0;
  const schedule = inferDefaultSchedule(promptText, input.startsAt);
  const slug = slugifyEventTitle(`${inferredTitle}-${county}`);
  const notePart =
    input.notes?.trim() && input.notes.trim() !== inferredTitle
      ? ` ${input.notes.trim()}`
      : "";

  const description = isOnline
    ? `Join ${inferredTitle} live from anywhere in Kenya and beyond.${notePart} Lock in your instant digital access link via M-Pesa STK Push in seconds.`
    : `Experience ${inferredTitle} at ${venue}, ${county} — curated for high-energy connection, crisp production, and smooth entry.${notePart} Book via M-Pesa and get your QR pass delivered straight to your phone and email.`;

  const highlights = isOnline
    ? [
        `Live interactive ${category} session streaming in HD`,
        "Instant access link sent by SMS & Email after M-Pesa confirmation",
        "Replay and speaker Q&A access included with VIP passes",
      ]
    : [
        `Curated ${category} showcase at ${venue}, ${county}`,
        "Fast M-Pesa checkout with instant SMS, Email & PDF QR pass",
        isHybrid
          ? "In-person floor access plus private livestream backup"
          : "Express QR gate check-in for faster arrival",
      ];

  const faqs = [
    {
      question: "How do I receive my ticket after paying with M-Pesa?",
      answer:
        "Once you authorize the M-Pesa prompt on your phone, your QR pass and receipt are dispatched immediately via SMS, Email, and downloadable PDF.",
    },
    {
      question: isOnline ? "How do I join the online event?" : "What should I bring to the gate?",
      answer: isOnline
        ? "Open your Order Hub link or confirmation email 10 minutes before start time and tap Join Stream."
        : "Carry your QR pass on your phone (or printed PDF) plus a valid national ID or passport if age-restricted.",
    },
  ];

  const gateInstructions = isOnline
    ? "Sign into your stream link 10 minutes early using the button in your confirmation email or Order Hub."
    : `Gates open 45 minutes before showtime at ${venue}. Keep your QR brightness up for 2-second scan entry.`;

  const maxPromptPrice =
    priceMatches.length > 1
      ? Math.max(...priceMatches.filter((n) => n >= basePrice && n <= 250000))
      : 0;

  const suggestedTiers = isFree
    ? [
        {
          name: "Free RSVP Pass",
          price_kes: 0,
          compare_at_price_kes: null,
          badge_text: "Free",
          capacity: 200,
        },
        {
          name: "Priority Seating",
          price_kes: 500,
          compare_at_price_kes: 800,
          badge_text: "Priority",
          capacity: 50,
        },
      ]
    : [
        {
          name: "Early Bird",
          price_kes: basePrice,
          compare_at_price_kes: Math.round((basePrice * 1.35) / 50) * 50,
          badge_text: "Limited",
          capacity: 100,
        },
        {
          name: "Regular Advance",
          price_kes: Math.round((basePrice * 1.35) / 50) * 50,
          compare_at_price_kes: Math.round((basePrice * 1.65) / 50) * 50,
          badge_text: "Most Popular",
          capacity: 250,
        },
        {
          name: "VIP Experience",
          price_kes:
            maxPromptPrice > basePrice
              ? maxPromptPrice
              : Math.round((basePrice * 2.2) / 100) * 100,
          compare_at_price_kes:
            maxPromptPrice > basePrice
              ? Math.round((maxPromptPrice * 1.25) / 100) * 100
              : Math.round((basePrice * 2.8) / 100) * 100,
          badge_text: "VIP",
          capacity: 60,
        },
      ];

  const promoCaption = `🎟️ ${inferredTitle} is happening in ${
    isOnline ? "Online" : `${venue}, ${county}`
  }! Passes start from ${
    isFree ? "FREE" : `KES ${suggestedTiers[0].price_kes.toLocaleString()}`
  } via instant M-Pesa checkout on TicketProm. Grab Early Bird before prices jump!`;

  return {
    provider: "builtin",
    title: inferredTitle,
    slug,
    category,
    county,
    venue,
    eventFormat: inferredFormat,
    startsAt: schedule.startsAt,
    endsAt: schedule.endsAt,
    description,
    highlights,
    faqs,
    gateInstructions,
    suggestedTiers,
    promoCaption,
  };
}

/**
 * Generates a complete Kenyan event draft (metadata, schedule, copy, FAQs, gate notes, and KES tiers).
 */
export async function generateEventDraftWithAI(
  input: EventCopilotInput
): Promise<EventCopilotDraft> {
  const fallback = heuristicEventDraft(input);
  const status = getAiProviderStatus();
  if (!status.externalConfigured) {
    return fallback;
  }

  const llm = await callStructuredLLM<Partial<Omit<EventCopilotDraft, "provider">>>({
    systemPrompt:
      "You are an expert Kenyan live-events producer & pricing strategist. Given a prompt or event fields, generate strictly valid JSON with keys: title (string <= 72 chars), slug (lowercase kebab-case), category (one of Music, Festival, Conference, Parties, Nightlife, Sports, Comedy, Transport, Online, Food and culture, Other), county (Kenyan county e.g. Nairobi, Mombasa, Kwale, Nakuru, Kisumu, Kiambu, Uasin Gishu, Kilifi), venue, eventFormat ('in_person' | 'online' | 'hybrid'), description (2-3 crisp conversion sentences), highlights (3 short strings), faqs (2-3 objects {question, answer}), gateInstructions (1 short sentence), suggestedTiers (2-3 objects {name, price_kes, compare_at_price_kes, badge_text, capacity} in KES integers), promoCaption (short WhatsApp share copy).",
    userPrompt: JSON.stringify(input),
  });

  if (!llm || !llm.description || !Array.isArray(llm.suggestedTiers)) {
    return fallback;
  }

  return {
    provider: status.provider,
    title: String(llm.title || fallback.title).slice(0, 72),
    slug: slugifyEventTitle(String(llm.slug || llm.title || fallback.slug)),
    category: String(llm.category || fallback.category).slice(0, 40),
    county: String(llm.county || fallback.county).slice(0, 40),
    venue: String(llm.venue || fallback.venue).slice(0, 80),
    eventFormat:
      llm.eventFormat === "online" || llm.eventFormat === "hybrid" || llm.eventFormat === "in_person"
        ? llm.eventFormat
        : fallback.eventFormat,
    startsAt: fallback.startsAt,
    endsAt: fallback.endsAt,
    description: String(llm.description).slice(0, 1200),
    highlights: Array.isArray(llm.highlights) && llm.highlights.length > 0
      ? llm.highlights.slice(0, 5).map((h) => String(h).slice(0, 160))
      : fallback.highlights,
    faqs: Array.isArray(llm.faqs) && llm.faqs.length > 0
      ? llm.faqs.slice(0, 4).map((f) => ({
          question: String(f.question || "").slice(0, 160),
          answer: String(f.answer || "").slice(0, 400),
        }))
      : fallback.faqs,
    gateInstructions: String(llm.gateInstructions || fallback.gateInstructions).slice(0, 300),
    suggestedTiers:
      llm.suggestedTiers.length > 0
        ? llm.suggestedTiers.slice(0, 4).map((t) => ({
            name: String(t.name || "Pass").slice(0, 60),
            price_kes: Math.max(0, Math.round(Number(t.price_kes) || 0)),
            compare_at_price_kes:
              t.compare_at_price_kes !== null && t.compare_at_price_kes !== undefined
                ? Math.max(0, Math.round(Number(t.compare_at_price_kes) || 0))
                : null,
            badge_text: String(t.badge_text || "").slice(0, 24),
            capacity: Math.max(10, Math.round(Number(t.capacity) || 100)),
          }))
        : fallback.suggestedTiers,
    promoCaption: String(llm.promoCaption || fallback.promoCaption).slice(0, 400),
  };
}

export interface AdminInsightsSnapshot {
  stats: {
    totalRevenue: number;
    ticketsSold: number;
    publishedEvents: number;
    pendingEvents: number;
    paidOrders: number;
    pendingOrders: number;
    failedOrders: number;
    expiredOrders: number;
  };
  pendingSubmissions: Array<{
    id: string;
    title: string;
    venue?: string;
    county?: string;
    starts_at?: string;
    minPriceKes?: number;
    totalCapacity?: number;
  }>;
  activeEvents: Array<{
    id: string;
    title: string;
    sold: number;
    capacity: number;
    revenueKes?: number;
  }>;
  readiness?: {
    emailConfigured?: boolean;
    smsConfigured?: boolean;
    cronSecretConfigured?: boolean;
  };
}

export interface AdminAiInsights {
  provider: AiProviderKind;
  headline: string;
  healthScore: number;
  highlights: string[];
  risks: Array<{
    severity: "high" | "medium" | "low";
    title: string;
    detail: string;
    targetTab?: string;
  }>;
  submissionFlags: Array<{
    eventId: string;
    title: string;
    status: "ready" | "needs_review";
    notes: string[];
  }>;
  recommendedActions: Array<{
    label: string;
    detail: string;
    tab: string;
  }>;
}

function heuristicAdminInsights(snapshot: AdminInsightsSnapshot): AdminAiInsights {
  const { stats, pendingSubmissions, activeEvents, readiness } = snapshot;
  const totalCheckouts = stats.paidOrders + stats.failedOrders + stats.expiredOrders;
  const conversionPct =
    totalCheckouts > 0 ? Math.round((stats.paidOrders / totalCheckouts) * 100) : 100;

  let healthScore = 88;
  const risks: AdminAiInsights["risks"] = [];
  const highlights: string[] = [
    `Settled revenue is KES ${stats.totalRevenue.toLocaleString()} across ${stats.ticketsSold.toLocaleString()} tickets (${conversionPct}% M-Pesa completion rate).`,
    `${stats.publishedEvents} published event${stats.publishedEvents === 1 ? "" : "s"} currently live on the catalog.`,
  ];

  if (stats.pendingEvents > 0) {
    healthScore -= 5;
    risks.push({
      severity: "medium",
      title: `${stats.pendingEvents} organizer event${stats.pendingEvents === 1 ? "" : "s"} awaiting approval`,
      detail: "Faster review unlocks ticket sales and organizer trust.",
      targetTab: "events",
    });
  }

  if (totalCheckouts >= 5 && conversionPct < 60) {
    healthScore -= 14;
    risks.push({
      severity: "high",
      title: `Checkout drop-off elevated (${conversionPct}% completion)`,
      detail: `${stats.expiredOrders} expired & ${stats.failedOrders} failed attempts detected. Run sweep or inspect M-Pesa callbacks.`,
      targetTab: "orders",
    });
  } else if (stats.pendingOrders > 3) {
    healthScore -= 6;
    risks.push({
      severity: "medium",
      title: `${stats.pendingOrders} pending M-Pesa holds active`,
      detail: "Verify whether Daraja callbacks settled or need manual reconciliation.",
      targetTab: "orders",
    });
  }

  if (readiness && !readiness.emailConfigured) {
    healthScore -= 8;
    risks.push({
      severity: "medium",
      title: "Transactional email provider missing",
      detail: "Set RESEND_API_KEY and EMAIL_FROM to send live ticket & organizer emails.",
      targetTab: "overview",
    });
  }
  if (readiness && !readiness.smsConfigured) {
    healthScore -= 5;
    risks.push({
      severity: "low",
      title: "Live SMS gateway still in simulation",
      detail: "Add Africa's Talking production credentials when ready for live SMS pass delivery.",
      targetTab: "overview",
    });
  }

  const now = Date.now();
  const submissionFlags: AdminAiInsights["submissionFlags"] = pendingSubmissions.map((sub) => {
    const notes: string[] = [];
    if (!sub.venue || !sub.county) notes.push("Missing full venue or county");
    if ((sub.totalCapacity ?? 0) <= 0) notes.push("Zero ticket capacity configured");
    if (sub.starts_at && new Date(sub.starts_at).getTime() < now) {
      notes.push("Start date is already in the past");
    }
    if ((sub.minPriceKes ?? 0) > 50000) {
      notes.push("High minimum ticket price (> KES 50,000) — verify organizer tier");
    }
    return {
      eventId: sub.id,
      title: sub.title,
      status: notes.length > 0 ? "needs_review" : "ready",
      notes: notes.length > 0 ? notes : ["All pricing, venue & schedule checks look clean"],
    };
  });

  const lowSellEvents = activeEvents.filter(
    (e) => e.capacity >= 50 && e.sold / e.capacity < 0.15
  );
  if (lowSellEvents.length > 0) {
    highlights.push(
      `${lowSellEvents.length} active event${lowSellEvents.length === 1 ? " is" : "s are"} below 15% sell-through — consider promo boosts.`
    );
  }

  const recommendedActions: AdminAiInsights["recommendedActions"] = [];
  if (stats.pendingEvents > 0) {
    recommendedActions.push({
      label: "Review Pending Events",
      detail: `Approve or request edits for ${stats.pendingEvents} queued submission${stats.pendingEvents === 1 ? "" : "s"}.`,
      tab: "events",
    });
  }
  if (stats.pendingOrders > 0 || stats.expiredOrders > 0) {
    recommendedActions.push({
      label: "Reconcile & Sweep Orders",
      detail: "Check pending M-Pesa receipts and recover abandoned checkouts.",
      tab: "orders",
    });
  }
  recommendedActions.push({
    label: "Boost High-Potential Events",
    detail: "Feature top events or share Early Bird promo codes to lift conversion.",
    tab: "promotions",
  });

  const headline =
    risks.some((r) => r.severity === "high")
      ? "Attention needed on checkout conversion & order reconciliation"
      : stats.pendingEvents > 0
      ? `${stats.pendingEvents} new event submission${stats.pendingEvents === 1 ? "" : "s"} ready for review`
      : "Platform operations healthy and ready for ticket volume";

  return {
    provider: "builtin",
    headline,
    healthScore: Math.max(35, Math.min(100, healthScore)),
    highlights,
    risks,
    submissionFlags,
    recommendedActions: recommendedActions.slice(0, 3),
  };
}

/**
 * Produces executive insights, risk flags, and pending-event audit notes for the Admin Overview.
 */
export async function generateAdminInsightsWithAI(
  snapshot: AdminInsightsSnapshot
): Promise<AdminAiInsights> {
  const baseline = heuristicAdminInsights(snapshot);
  const status = getAiProviderStatus();
  if (!status.externalConfigured) {
    return baseline;
  }

  const llm = await callStructuredLLM<Omit<AdminAiInsights, "provider">>({
    systemPrompt:
      "You are the TicketProm Kenya Chief Operations AI Analyst. Analyze admin metrics, pending organizer event submissions, and readiness state. Return strictly valid JSON matching { headline: string, healthScore: number (0-100), highlights: string[], risks: [{severity:'high'|'medium'|'low', title, detail, targetTab}], submissionFlags: [{eventId, title, status:'ready'|'needs_review', notes:string[]}], recommendedActions: [{label, detail, tab}] }. Keep copy concise and operational.",
    userPrompt: JSON.stringify(snapshot),
  });

  if (!llm || !llm.headline) {
    return baseline;
  }

  return {
    provider: status.provider,
    headline: String(llm.headline).slice(0, 180),
    healthScore: Math.max(0, Math.min(100, Math.round(Number(llm.healthScore) || baseline.healthScore))),
    highlights: Array.isArray(llm.highlights) && llm.highlights.length > 0
      ? llm.highlights.slice(0, 4).map((h) => String(h).slice(0, 200))
      : baseline.highlights,
    risks: Array.isArray(llm.risks) ? llm.risks.slice(0, 5) : baseline.risks,
    submissionFlags:
      Array.isArray(llm.submissionFlags) && llm.submissionFlags.length > 0
        ? llm.submissionFlags
        : baseline.submissionFlags,
    recommendedActions:
      Array.isArray(llm.recommendedActions) && llm.recommendedActions.length > 0
        ? llm.recommendedActions.slice(0, 3)
        : baseline.recommendedActions,
  };
}
