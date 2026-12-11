import { env } from "../../config/env";
import { AppError } from "../../lib/errors";
import { logger } from "../../lib/logger";
import type { ChatMessage, LlmCompletionOptions, LlmProvider } from "./types";

function mapFetchError(err: unknown): never {
  const name = err instanceof Error ? err.name : "";
  const message = err instanceof Error ? err.message : String(err);
  if (
    name === "AbortError" ||
    name === "TimeoutError" ||
    /aborted|timeout/i.test(message)
  ) {
    throw new AppError("Language model request timed out", {
      statusCode: 504,
      code: "LLM_TIMEOUT",
      cause: err,
    });
  }
  throw new AppError("Language model is unavailable", {
    statusCode: 502,
    code: "LLM_UNAVAILABLE",
    cause: err,
  });
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
): Promise<Response> {
  const signal = AbortSignal.timeout(env.LLM_TIMEOUT_MS);
  try {
    return await fetch(url, { ...init, signal });
  } catch (err) {
    mapFetchError(err);
  }
}

const MOCK_STOPWORDS = new Set([
  "a",
  "an",
  "the",
  "is",
  "are",
  "was",
  "were",
  "be",
  "been",
  "being",
  "to",
  "of",
  "in",
  "on",
  "for",
  "and",
  "or",
  "but",
  "with",
  "from",
  "by",
  "at",
  "as",
  "it",
  "this",
  "that",
  "these",
  "those",
  "what",
  "which",
  "who",
  "whom",
  "how",
  "many",
  "much",
  "can",
  "could",
  "should",
  "would",
  "do",
  "does",
  "did",
  "get",
  "got",
  "about",
  "into",
  "their",
  "there",
  "them",
  "they",
  "you",
  "your",
  "me",
  "my",
  "we",
  "our",
]);

function mockTokens(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9$\s.-]/g, " ")
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length > 1 && !MOCK_STOPWORDS.has(t));
}

function parseMockExcerpts(system: string): Array<{ id: number; text: string }> {
  const excerpts: Array<{ id: number; text: string }> = [];
  const re =
    /<<<DOCUMENT_EXCERPT\s+id=(\d+)[^>]*>>>\s*([\s\S]*?)\s*<<<END_DOCUMENT_EXCERPT>>>/gi;
  let match: RegExpExecArray | null;
  while ((match = re.exec(system)) !== null) {
    excerpts.push({ id: Number(match[1]), text: match[2].trim() });
  }
  return excerpts;
}

function normalizeExcerptText(text: string): string {
  // PDF extractors often hard-wrap lines; join wraps that are not real sentence breaks.
  return text
    .replace(/\r\n/g, "\n")
    .replace(/([^\n.!?])\n+(?=[a-z0-9])/gi, "$1 ")
    .replace(/\n+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function splitSentences(text: string): string[] {
  const normalized = normalizeExcerptText(text);
  return normalized
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.replace(/\s+/g, " ").trim())
    .filter((s) => s.length > 20);
}

/**
 * Local/dev stand-in: extract the most question-relevant sentences from
 * retrieved excerpts so demos work without a paid LLM API key.
 */
function mockGroundedAnswer(question: string, system: string): string {
  const excerpts = parseMockExcerpts(system);
  if (excerpts.length === 0) {
    return JSON.stringify({
      answer:
        "The answer cannot be found in the uploaded documents. The retrieved excerpts do not contain enough evidence to answer this question.",
      evidenceQuality: "INSUFFICIENT",
      interpretationNote: null,
      sourceExcerptIds: [],
    });
  }

  const qTokens = mockTokens(question);
  type Hit = { excerptId: number; sentence: string; score: number };
  const hits: Hit[] = [];

  for (const excerpt of excerpts) {
    const sentences = splitSentences(excerpt.text);
    const candidates = sentences.length ? sentences : [excerpt.text.slice(0, 400)];
    for (const sentence of candidates) {
      const sTokens = new Set(mockTokens(sentence));
      let score = 0;
      for (const t of qTokens) {
        if (sTokens.has(t)) score += 1;
        // light stemming: "days" ~ "day"
        if (t.endsWith("s") && sTokens.has(t.slice(0, -1))) score += 1;
      }
      // Prefer sentences that contain numbers/currency when the question asks how many / amount
      if (/\b(how many|how much|amount|stipend|usd|\$|days?|hours?)\b/i.test(question)) {
        if (/\d|usd|\$/i.test(sentence)) score += 2;
      }
      if (score > 0) hits.push({ excerptId: excerpt.id, sentence, score });
    }
  }

  hits.sort((a, b) => b.score - a.score);
  const best = hits[0];
  const minScore = Math.max(2, Math.ceil(qTokens.length * 0.25));

  if (!best || best.score < minScore) {
    return JSON.stringify({
      answer:
        "The answer cannot be found in the uploaded documents. The retrieved excerpts do not contain enough evidence to answer this question.",
      evidenceQuality: "INSUFFICIENT",
      interpretationNote: null,
      sourceExcerptIds: [],
    });
  }

  const chosen: Hit[] = [];
  for (const hit of hits) {
    if (hit.score < best.score - 2) break;
    if (chosen.some((c) => c.sentence === hit.sentence)) continue;
    chosen.push(hit);
    if (chosen.length >= 3) break;
  }

  // Prefer the single best sentence when it clearly wins; avoid stuffing unrelated hits.
  const primary =
    chosen.length > 1 && chosen[0]!.score >= (chosen[1]?.score ?? 0) + 2
      ? [chosen[0]!]
      : chosen.slice(0, 2);

  const body = primary.map((h) => h.sentence.replace(/\s+/g, " ").trim()).join(" ");
  const answer = body.endsWith(".") ? body : `${body}.`;
  const evidenceQuality =
    best.score >= minScore + 3 ? "STRONG" : best.score >= minScore + 1 ? "MODERATE" : "WEAK";

  return JSON.stringify({
    answer,
    evidenceQuality,
    interpretationNote: null,
    sourceExcerptIds: [...new Set(primary.map((h) => h.excerptId))].sort((a, b) => a - b),
  });
}

class MockLlmProvider implements LlmProvider {
  readonly name = "mock";

  async complete(options: LlmCompletionOptions): Promise<string> {
    const lastUser = [...options.messages].reverse().find((m) => m.role === "user");
    const system = options.messages
      .filter((m) => m.role === "system")
      .map((m) => m.content)
      .join("\n");
    const question = lastUser?.content?.trim() || "";
    return mockGroundedAnswer(question, system);
  }
}

class OpenAiCompatibleLlmProvider implements LlmProvider {
  readonly name: string;
  private readonly apiKey: string;
  private readonly baseUrl: string;
  private readonly model: string;

  constructor(name: string, apiKey: string, baseUrl: string, model: string) {
    this.name = name;
    this.apiKey = apiKey;
    this.baseUrl = baseUrl.replace(/\/$/, "");
    this.model = model;
  }

  async complete(options: LlmCompletionOptions): Promise<string> {
    let response: Response;
    try {
      response = await fetchWithTimeout(`${this.baseUrl}/chat/completions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${this.apiKey}`,
        },
        body: JSON.stringify({
          model: this.model,
          messages: options.messages,
          temperature: options.temperature ?? 0.2,
          max_tokens: options.maxTokens ?? 1024,
        }),
      });
    } catch (err) {
      if (err instanceof AppError) throw err;
      mapFetchError(err);
    }

    if (!response.ok) {
      const body = await response.text();
      logger.error(
        { status: response.status, bodyLength: body.length },
        "LLM request failed",
      );
      throw new AppError("Language model request failed", {
        statusCode: 502,
        code: "LLM_ERROR",
      });
    }

    const data = (await response.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = data.choices?.[0]?.message?.content;
    if (!content) {
      throw new AppError("Language model returned an empty response", {
        statusCode: 502,
        code: "LLM_EMPTY_RESPONSE",
      });
    }
    return content;
  }
}

class AnthropicLlmProvider implements LlmProvider {
  readonly name = "anthropic";
  private readonly apiKey: string;
  private readonly baseUrl: string;
  private readonly model: string;

  constructor(apiKey: string, baseUrl: string, model: string) {
    this.apiKey = apiKey;
    this.baseUrl = baseUrl.replace(/\/$/, "") || "https://api.anthropic.com";
    this.model = model;
  }

  async complete(options: LlmCompletionOptions): Promise<string> {
    const system = options.messages
      .filter((m) => m.role === "system")
      .map((m) => m.content)
      .join("\n\n");
    const messages = options.messages
      .filter((m) => m.role !== "system")
      .map((m: ChatMessage) => ({ role: m.role, content: m.content }));

    let response: Response;
    try {
      response = await fetchWithTimeout(`${this.baseUrl}/v1/messages`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": this.apiKey,
          "anthropic-version": "2023-06-01",
        },
        body: JSON.stringify({
          model: this.model,
          max_tokens: options.maxTokens ?? 1024,
          system: system || undefined,
          messages,
        }),
      });
    } catch (err) {
      if (err instanceof AppError) throw err;
      mapFetchError(err);
    }

    if (!response.ok) {
      const body = await response.text();
      logger.error(
        { status: response.status, bodyLength: body.length },
        "Anthropic request failed",
      );
      throw new AppError("Language model request failed", {
        statusCode: 502,
        code: "LLM_ERROR",
      });
    }

    const data = (await response.json()) as {
      content?: Array<{ type: string; text?: string }>;
    };
    const text = data.content?.find((c) => c.type === "text")?.text;
    if (!text) {
      throw new AppError("Language model returned an empty response", {
        statusCode: 502,
        code: "LLM_EMPTY_RESPONSE",
      });
    }
    return text;
  }
}

let llmInstance: LlmProvider | null = null;

export function resetLlmProviderForTests(): void {
  llmInstance = null;
}

export function getLlmProvider(): LlmProvider {
  if (llmInstance) return llmInstance;

  switch (env.LLM_PROVIDER) {
    case "mock":
      llmInstance = new MockLlmProvider();
      break;
    case "openai":
      llmInstance = new OpenAiCompatibleLlmProvider(
        "openai",
        env.LLM_API_KEY,
        env.LLM_BASE_URL || "https://api.openai.com/v1",
        env.LLM_MODEL,
      );
      break;
    case "ollama":
      llmInstance = new OpenAiCompatibleLlmProvider(
        "ollama",
        env.LLM_API_KEY || "ollama",
        env.LLM_BASE_URL || "http://127.0.0.1:11434/v1",
        env.LLM_MODEL,
      );
      break;
    case "anthropic":
      llmInstance = new AnthropicLlmProvider(env.LLM_API_KEY, env.LLM_BASE_URL, env.LLM_MODEL);
      break;
    default:
      throw new AppError(`Unsupported LLM provider: ${env.LLM_PROVIDER}`, {
        statusCode: 500,
        code: "CONFIG_ERROR",
      });
  }

  logger.info({ provider: llmInstance.name }, "LLM provider ready");
  return llmInstance;
}
