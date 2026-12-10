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

class MockLlmProvider implements LlmProvider {
  readonly name = "mock";

  async complete(options: LlmCompletionOptions): Promise<string> {
    const lastUser = [...options.messages].reverse().find((m) => m.role === "user");
    const system = options.messages
      .filter((m) => m.role === "system")
      .map((m) => m.content)
      .join("\n");

    const hasExcerpts = /<<<DOCUMENT_EXCERPT/i.test(system);
    if (!hasExcerpts) {
      return JSON.stringify({
        answer:
          "The answer cannot be found in the uploaded documents. The retrieved excerpts do not contain enough evidence to answer this question.",
        evidenceQuality: "INSUFFICIENT",
        interpretationNote: null,
        sourceExcerptIds: [],
      });
    }

    const question = lastUser?.content?.slice(0, 160) ?? "your question";
    return JSON.stringify({
      answer: `Based on the provided document excerpts, here is a concise answer regarding “${question}”. Review the cited supporting text for specifics. (Mock provider — configure a real LLM for production.)`,
      evidenceQuality: "MODERATE",
      interpretationNote:
        "Direct evidence is limited to the retrieved excerpts; surrounding wording may paraphrase those passages.",
      sourceExcerptIds: [1],
    });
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
