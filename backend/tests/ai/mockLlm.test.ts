import { describe, expect, it } from "vitest";
import { resetLlmProviderForTests, getLlmProvider } from "../../src/services/ai/llm";

describe("MockLlmProvider grounded answers", () => {
  it("answers from excerpt sentences that match the question", async () => {
    resetLlmProviderForTests();
    process.env.LLM_PROVIDER = "mock";
    const llm = getLlmProvider();
    const raw = await llm.complete({
      messages: [
        {
          role: "system",
          content: [
            "<<<DOCUMENT_EXCERPT id=1 document=\"Policy\" page=1>>>",
            "Full-time employees in Engineering may work remotely up to 3 days per week after a 90-day probation period.",
            "Internet bills are not reimbursable under this policy.",
            "<<<END_DOCUMENT_EXCERPT>>>",
          ].join("\n"),
        },
        {
          role: "user",
          content: "How many remote days can Engineering get per week?",
        },
      ],
    });
    const parsed = JSON.parse(raw) as {
      answer: string;
      evidenceQuality: string;
      sourceExcerptIds: number[];
    };
    expect(parsed.evidenceQuality).not.toBe("INSUFFICIENT");
    expect(parsed.answer.toLowerCase()).toMatch(/3 days|remotely/);
    expect(parsed.sourceExcerptIds).toContain(1);
  });

  it("returns INSUFFICIENT when the question is not in the excerpts", async () => {
    resetLlmProviderForTests();
    const llm = getLlmProvider();
    const raw = await llm.complete({
      messages: [
        {
          role: "system",
          content: [
            "<<<DOCUMENT_EXCERPT id=1 document=\"Policy\" page=1>>>",
            "Full-time employees in Engineering may work remotely up to 3 days per week.",
            "<<<END_DOCUMENT_EXCERPT>>>",
          ].join("\n"),
        },
        { role: "user", content: "What is the CEO salary?" },
      ],
    });
    const parsed = JSON.parse(raw) as { evidenceQuality: string; answer: string };
    expect(parsed.evidenceQuality).toBe("INSUFFICIENT");
    expect(parsed.answer.toLowerCase()).toMatch(/cannot be found|insufficient|not contain/);
  });
});
