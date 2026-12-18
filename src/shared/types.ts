export type IssueCategory = "spelling" | "grammar" | "punctuation" | "clarity" | "style" | "tone";

/** An issue as returned by the model: located by exact text + occurrence, never by offset. */
export interface RawIssue {
  original: string;
  occurrence: number;
  replacement: string;
  category: IssueCategory;
  explanation: string;
}

/** An issue resolved to character offsets in the checked text. */
export interface Issue extends RawIssue {
  id: string;
  start: number;
  end: number;
}

export type Tone = "formal" | "friendly" | "concise" | "confident";

export type Settings = {
  apiKey: string;
  model: string;
  explainIn: "en" | "mn";
  enabled: boolean;
  disabledSites: string[];
  checkStyle: boolean;
  baseURL: string;
};

export const DEFAULT_SETTINGS: Settings = {
  apiKey: "",
  model: "claude-opus-5-5",
  explainIn: "en",
  enabled: true,
  disabledSites: [],
  checkStyle: true,
  baseURL: "",
};

export type Request =
  | { type: "check"; text: string }
  | { type: "rewrite"; text: string; tone: Tone }
  | { type: "testKey" };

export type CheckResponse =
  | { ok: true; language: string; issues: RawIssue[] }
  | { ok: false; error: string };

export type RewriteResponse = { ok: true; text: string } | { ok: false; error: string };
