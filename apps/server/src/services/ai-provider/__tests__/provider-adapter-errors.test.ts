import { describe, it, expect, vi, beforeEach } from "vitest";
import { OpenAIAdapter } from "../openai-adapter.js";
import { GeminiAdapter } from "../gemini-adapter.js";
import { NvidiaNimAdapter } from "../nvidia-nim-adapter.js";

/**
 * Testing-gaps (#11) adapter error paths not covered by
 * provider-adapters.test.ts (happy-path mapping) or
 * provider-manager.test.ts (fallback chain):
 * - Nvidia structured output (only its completion was pinned)
 * - SDK rejections propagate unwrapped (the manager's fallback depends
 *   on adapters throwing; there is deliberately no normalization layer)
 * - malformed JSON content in structured mode rejects (SyntaxError from
 *   extractAndParseJson) instead of resolving a fabricated value
 * - empty-choices completions resolve content "" (documented behavior)
 *
 * Mock pattern mirrors provider-adapters.test.ts.
 */
const mockCreate = vi.fn();
vi.mock("openai", () => {
  // Vitest 5: mock implementations used with `new` must be real
  // constructors (arrow-function impls are no longer constructable).
  return {
    default: class FakeOpenAI {
      chat = { completions: { create: mockCreate } };
    },
  };
});

const mockGenerateContent = vi.fn();
vi.mock("@google/genai", () => {
  return {
    GoogleGenAI: class FakeGoogleGenAI {
      models = { generateContent: mockGenerateContent };
    },
  };
});

function openAiResponse(content: string) {
  return {
    choices: [{ message: { content } }],
    model: "gpt-4o-mini",
    usage: { prompt_tokens: 3, completion_tokens: 2, total_tokens: 5 },
  };
}

describe("AI adapter error paths (#11)", () => {
  beforeEach(() => {
    mockCreate.mockReset();
    mockGenerateContent.mockReset();
  });

  it("openai: SDK rejection propagates unwrapped from completion", async () => {
    mockCreate.mockRejectedValue(
      new Error("401 Unauthorized: invalid api key"),
    );
    const adapter = new OpenAIAdapter("sk-test");
    await expect(adapter.generateCompletion("hi")).rejects.toThrow(
      /401 Unauthorized/,
    );
  });

  it("openai: malformed structured content rejects with SyntaxError", async () => {
    mockCreate.mockResolvedValue(openAiResponse("not json at all"));
    const adapter = new OpenAIAdapter("sk-test");
    await expect(adapter.generateStructuredOutput("hi", "sys")).rejects.toThrow(
      SyntaxError,
    );
  });

  it("openai: empty choices resolve to empty content (no fabricated text)", async () => {
    mockCreate.mockResolvedValue({ choices: [], model: "gpt-4o-mini" });
    const adapter = new OpenAIAdapter("sk-test");
    const result = await adapter.generateCompletion("hi");
    expect(result.content).toBe("");
  });

  it("gemini: SDK rejection propagates unwrapped from completion", async () => {
    mockGenerateContent.mockRejectedValue(new Error("400 API key expired"));
    const adapter = new GeminiAdapter("AIza-test");
    await expect(adapter.generateCompletion("hi")).rejects.toThrow(
      /API key expired/,
    );
  });

  it("gemini: malformed structured content rejects with SyntaxError", async () => {
    mockGenerateContent.mockResolvedValue({
      text: "garbage {nope",
      usageMetadata: {},
    });
    const adapter = new GeminiAdapter("AIza-test");
    await expect(adapter.generateStructuredOutput("hi", "sys")).rejects.toThrow(
      SyntaxError,
    );
  });

  it("nvidia: structured output maps JSON and requests json response format", async () => {
    mockCreate.mockResolvedValue(openAiResponse('{"keywords":["react","ts"]}'));
    const adapter = new NvidiaNimAdapter(
      "nv-test",
      "https://integrate.api.nvidia.com/v1",
    );
    const result = await adapter.generateStructuredOutput<{
      keywords: string[];
    }>("hi", "sys");
    expect(result).toEqual({ keywords: ["react", "ts"] });
    expect(mockCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        model: "openai/gpt-oss-20b",
        response_format: { type: "json_object" },
      }),
    );
  });

  it("nvidia: SDK rejection propagates unwrapped from structured output", async () => {
    mockCreate.mockRejectedValue(new Error("429 rate limited"));
    const adapter = new NvidiaNimAdapter(
      "nv-test",
      "https://integrate.api.nvidia.com/v1",
    );
    await expect(adapter.generateStructuredOutput("hi", "sys")).rejects.toThrow(
      /429 rate limited/,
    );
  });

  it("nvidia: malformed structured content rejects with SyntaxError", async () => {
    mockCreate.mockResolvedValue(openAiResponse("<html>error page</html>"));
    const adapter = new NvidiaNimAdapter(
      "nv-test",
      "https://integrate.api.nvidia.com/v1",
    );
    await expect(adapter.generateStructuredOutput("hi", "sys")).rejects.toThrow(
      SyntaxError,
    );
  });
});
