import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import { DEFAULT_SETTINGS, type Request, type Settings, type Tone } from "../shared/types.ts";

const IssueSchema = z.object({
  original: z.string(),
  occurrence: z.number().int(),
  replacement: z.string(),
  category: z.enum(["spelling", "grammar", "punctuation", "clarity", "style", "tone"]),
  explanation: z.string(),
});
const CheckSchema = z.object({ language: z.string(), issues: z.array(IssueSchema) });
const RewriteSchema = z.object({ text: z.string() });

const CHECK_SYSTEM = `You are a meticulous copy editor inside a browser extension. You receive text a user is typing.
Find real errors: spelling, grammar, punctuation, and (if enabled) clarity, style and tone problems.
The text may be English, Mongolian (Cyrillic), or a mix; judge each part by the rules of its own language.
Rules:
- "original" must be an exact, case-sensitive substring of the text, as short as possible while still unambiguous (usually 1-4 words).
- "occurrence" is which occurrence of that exact substring you mean, counting from 1.
- "replacement" is the corrected text for exactly that span. Keep the writer's voice; never rewrite whole sentences for style alone.
- Do not flag names, URLs, code, emoji, slang that is clearly intentional, or Latin-script tech terms inside Mongolian text (AI, prompt, ChatGPT).
- "explanation" is one short sentence.
- If there are no problems, return an empty issues list. Never invent problems.
- "language" is the main language: "en", "mn" or another ISO 639-1 code.`;

const TONE_HINTS: Record<Tone, string> = {
  formal: "more formal and professional",
  friendly: "warmer and more friendly",
  concise: "shorter and more concise, removing filler without losing meaning",
  confident: "more confident and direct, removing hedging",
};

async function getSettings(): Promise<Settings> {
  const s = await chrome.storage.sync.get(DEFAULT_SETTINGS);
  return { ...DEFAULT_SETTINGS, ...(s as Partial<Settings>) };
}

function makeClient(s: Settings): Anthropic {
  return new Anthropic({
    apiKey: s.apiKey,
    // The key belongs to the user and lives in their own browser profile, so browser use is acceptable here.
    dangerouslyAllowBrowser: true,
    ...(s.baseURL ? { baseURL: s.baseURL } : {}),
    maxRetries: 2,
    timeout: 60_000,
  });
}

function errorMessage(e: unknown): string {
  if (e instanceof Anthropic.AuthenticationError) return "Invalid API key. Open the extension options to fix it.";
  if (e instanceof Anthropic.PermissionDeniedError) return "This API key cannot use the selected model.";
  if (e instanceof Anthropic.NotFoundError) return "Model not found. Pick another model in the options.";
  if (e instanceof Anthropic.RateLimitError) return "Rate limited. Try again in a moment.";
  if (e instanceof Anthropic.BadRequestError) return `Request rejected: ${e.message}`;
  if (e instanceof Anthropic.APIError) return `API error ${e.status ?? ""}: ${e.message}`;
  return e instanceof Error ? e.message : String(e);
}

async function check(text: string) {
  const s = await getSettings();
  if (!s.apiKey) return { ok: false as const, error: "Add your Anthropic API key in the extension options." };
  const explain = s.explainIn === "mn" ? "Write every explanation in natural Mongolian (Cyrillic)." : "Write every explanation in English.";
  const scope = s.checkStyle ? "Include clarity, style and tone issues." : "Only report spelling, grammar and punctuation issues.";
  const res = await makeClient(s).messages.parse({
    model: s.model,
    max_tokens: 8000,
    system: `${CHECK_SYSTEM}\n${scope}\n${explain}`,
    output_config: { effort: "low", format: zodOutputFormat(CheckSchema) },
    messages: [{ role: "user", content: `<text>\n${text}\n</text>` }],
  });
  if (res.stop_reason === "refusal") return { ok: false as const, error: "The model declined to check this text." };
  if (!res.parsed_output) return { ok: false as const, error: `Could not read the model's answer (stop: ${res.stop_reason}).` };
  return { ok: true as const, ...res.parsed_output };
}

async function rewrite(text: string, tone: Tone) {
  const s = await getSettings();
  if (!s.apiKey) return { ok: false as const, error: "Add your Anthropic API key in the extension options." };
  const res = await makeClient(s).messages.parse({
    model: s.model,
    max_tokens: 8000,
    system:
      "You rewrite text for a user inside a browser extension. Keep the same language as the input (Mongolian stays Mongolian, English stays English), keep facts, names and links unchanged, fix any errors, and return only the rewritten text.",
    output_config: { effort: "low", format: zodOutputFormat(RewriteSchema) },
    messages: [{ role: "user", content: `Make this ${TONE_HINTS[tone]}:\n<text>\n${text}\n</text>` }],
  });
  if (res.stop_reason === "refusal") return { ok: false as const, error: "The model declined to rewrite this text." };
  if (!res.parsed_output) return { ok: false as const, error: "Could not read the model's answer." };
  return { ok: true as const, text: res.parsed_output.text };
}

async function testKey() {
  const s = await getSettings();
  if (!s.apiKey) return { ok: false as const, error: "No API key saved." };
  await makeClient(s).messages.create({
    model: s.model,
    max_tokens: 64,
    output_config: { effort: "low" },
    messages: [{ role: "user", content: "Reply with OK." }],
  });
  return { ok: true as const };
}

chrome.runtime.onMessage.addListener((msg: Request, _sender, sendResponse) => {
  const run = msg.type === "check" ? check(msg.text) : msg.type === "rewrite" ? rewrite(msg.text, msg.tone) : testKey();
  run.then(sendResponse, (e) => sendResponse({ ok: false, error: errorMessage(e) }));
  return true; // async response
});

chrome.runtime.onInstalled.addListener(({ reason }) => {
  if (reason === "install") chrome.runtime.openOptionsPage();
});
