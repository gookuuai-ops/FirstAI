import { fieldFor, type Field } from "./fields.ts";
import { CSS } from "./styles.ts";
import { strings, type Strings } from "./i18n.ts";
import { hash, locateIssues, shiftIssues } from "../shared/locate.ts";
import { DEFAULT_SETTINGS, type CheckResponse, type Issue, type RewriteResponse, type Settings, type Tone } from "../shared/types.ts";

const MAX_CHARS = 8000;
const MIN_CHARS = 8;
const DEBOUNCE_MS = 1200;

type Status = "idle" | "busy" | "ok" | "error";
interface State {
  field: Field;
  issues: Issue[];
  status: Status;
  error: string;
  dismissed: Set<string>;
  timer?: number;
  seq: number;
}

let settings: Settings = DEFAULT_SETTINGS;
let t: Strings = strings("en");
const states = new WeakMap<HTMLElement, State>();
const cache = new Map<string, Issue[]>();
let active: State | null = null;
let applying = false;
let panelOpen = false;
let openCardFor: string | null = null;

// ---------- UI shell (shadow DOM so page CSS can't touch it) ----------
const host = document.createElement("tidytext-root");
const shadow = host.attachShadow({ mode: "open" });
shadow.innerHTML = `<style>${CSS}</style><div class="layer"><div class="marks"></div><div class="badge" hidden></div><div class="card" hidden></div><div class="panel" hidden></div></div>`;
const marks = shadow.querySelector(".marks") as HTMLDivElement;
const badge = shadow.querySelector(".badge") as HTMLDivElement;
const card = shadow.querySelector(".card") as HTMLDivElement;
const panel = shadow.querySelector(".panel") as HTMLDivElement;
let mounted = false;
function mount() {
  if (!mounted && document.documentElement) {
    document.documentElement.append(host);
    mounted = true;
  }
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const show = (s: string) => esc(s).replace(/\n/g, "↵").replace(/^ | $/g, "·");
const dismissKey = (i: Issue) => `${i.original}\u0000${i.replacement}`;
const siteDisabled = () => !settings.enabled || settings.disabledSites.includes(location.hostname);

// ---------- Checking ----------
function send<T>(msg: unknown): Promise<T> {
  return new Promise((resolve) => {
    try {
      chrome.runtime.sendMessage(msg, (res) => {
        if (chrome.runtime.lastError || !res) resolve({ ok: false, error: chrome.runtime.lastError?.message ?? t.reload } as T);
        else resolve(res as T);
      });
    } catch {
      resolve({ ok: false, error: t.reload } as T);
    }
  });
}

function setIssues(st: State, issues: Issue[]) {
  st.issues = issues.filter((i) => !st.dismissed.has(dismissKey(i)));
}

async function runCheck(st: State) {
  const text = st.field.getText();
  if (text.trim().length < MIN_CHARS) {
    st.issues = [];
    st.status = "ok";
    return render();
  }
  if (text.length > MAX_CHARS) {
    st.issues = [];
    st.status = "error";
    st.error = t.tooLong;
    return render();
  }
  const key = hash(text);
  const hit = cache.get(key);
  if (hit) {
    setIssues(st, hit);
    st.status = "ok";
    return render();
  }
  const seq = ++st.seq;
  st.status = "busy";
  render();
  const res = await send<CheckResponse>({ type: "check", text });
  if (seq !== st.seq) return; // a newer check superseded this one
  if (st.field.getText() !== text) return schedule(st, 0);
  if (!res.ok) {
    st.status = "error";
    st.error = res.error;
    return render();
  }
  const located = locateIssues(text, res.issues);
  cache.set(key, located);
  if (cache.size > 200) cache.delete(cache.keys().next().value!);
  setIssues(st, located);
  st.status = "ok";
  render();
}

function schedule(st: State, delay = DEBOUNCE_MS) {
  clearTimeout(st.timer);
  st.timer = window.setTimeout(() => runCheck(st), delay);
}

/** Keep underlines attached to their words while the user types, until the next check lands. */
function reconcile(st: State) {
  const text = st.field.getText();
  const kept: Issue[] = [];
  for (const i of st.issues) {
    if (text.slice(i.start, i.end) === i.original) { kept.push(i); continue; }
    const from = Math.max(0, i.start - 200);
    const at = text.indexOf(i.original, from);
    if (at !== -1 && Math.abs(at - i.start) <= 200 && !kept.some((k) => at < k.end && at + i.original.length > k.start)) {
      kept.push({ ...i, start: at, end: at + i.original.length });
    }
  }
  st.issues = kept;
}

function stateFor(field: Field): State {
  let st = states.get(field.el);
  if (!st) {
    st = { field, issues: [], status: "idle", error: "", dismissed: new Set(), seq: 0 };
    states.set(field.el, st);
  } else {
    st.field = field;
  }
  return st;
}

// ---------- Actions ----------
function apply(st: State, issue: Issue) {
  applying = true;
  try {
    st.field.replace(issue.start, issue.end, issue.replacement);
  } finally {
    applying = false;
  }
  st.issues = shiftIssues(st.issues, issue.start, issue.end, issue.replacement.length);
  // Seed the cache so the follow-up check for the new text costs nothing.
  cache.set(hash(st.field.getText()), st.issues);
  hideCard();
  schedule(st);
  render();
}

function applyAll(st: State) {
  for (const i of [...st.issues].sort((a, b) => b.start - a.start)) apply(st, i);
}

function dismiss(st: State, issue: Issue) {
  st.dismissed.add(dismissKey(issue));
  st.issues = st.issues.filter((i) => i.id !== issue.id);
  hideCard();
  render();
}

// ---------- Rendering ----------
let frame = 0;
function render() {
  if (frame) return;
  frame = requestAnimationFrame(() => {
    frame = 0;
    draw();
  });
}

function draw() {
  marks.textContent = "";
  const st = active;
  if (!st || !st.field.el.isConnected || siteDisabled()) {
    badge.hidden = true;
    hideCard();
    return;
  }
  for (const i of st.issues) {
    for (const r of st.field.rects(i.start, i.end)) {
      const d = document.createElement("div");
      d.className = `ul ${i.category}${openCardFor === i.id ? " active" : ""}`;
      Object.assign(d.style, { left: `${r.left}px`, top: `${r.bottom - 2}px`, width: `${r.width}px` });
      marks.append(d);
    }
  }
  const box = st.field.el.getBoundingClientRect();
  const visible = box.bottom > 0 && box.top < innerHeight && box.width > 40;
  badge.hidden = !visible;
  if (visible) {
    const n = st.issues.length;
    badge.className = `badge ${st.status === "busy" ? "busy" : st.status === "error" ? "fail" : n ? "errors" : ""}`;
    badge.textContent = st.status === "busy" ? "" : st.status === "error" ? "!" : n ? String(n) : "✓";
    badge.title = st.status === "error" ? st.error : st.status === "busy" ? t.checking : n ? t.issues(n) : t.noIssues;
    const bottom = Math.min(box.bottom, innerHeight) - 32;
    Object.assign(badge.style, { left: `${box.right - 32}px`, top: `${Math.max(box.top + 4, bottom)}px` });
  }
  if (panelOpen) drawPanel(st);
}

function fixHtml(i: Issue) {
  if (!i.replacement) return `<del>${show(i.original)}</del> <ins data-act="accept">${t.remove}</ins>`;
  return `<del>${show(i.original)}</del> → <ins data-act="accept">${show(i.replacement)}</ins>`;
}

function showCard(st: State, issue: Issue, anchor: DOMRect) {
  openCardFor = issue.id;
  card.innerHTML = `<div class="cat">${t[issue.category]}</div><div class="fix">${fixHtml(issue)}</div>
    <div class="why">${esc(issue.explanation)}</div>
    <div class="row"><button class="primary" data-act="accept">${t.accept}</button><button class="ghost" data-act="dismiss">${t.dismiss}</button></div>`;
  card.hidden = false;
  const top = anchor.bottom + 8 + 180 > innerHeight ? anchor.top - 8 - card.offsetHeight : anchor.bottom + 8;
  Object.assign(card.style, { left: `${Math.min(anchor.left, innerWidth - 330)}px`, top: `${Math.max(8, top)}px` });
  card.onclick = (e) => {
    const act = (e.target as HTMLElement).closest("[data-act]")?.getAttribute("data-act");
    if (act === "accept") apply(st, issue);
    if (act === "dismiss") dismiss(st, issue);
  };
  render();
}

function hideCard() {
  if (card.hidden) return;
  card.hidden = true;
  openCardFor = null;
}

function drawPanel(st: State) {
  const items = st.issues
    .map(
      (i) => `<div class="item" data-id="${esc(i.id)}"><div class="cat">${t[i.category]}</div><div class="fix">${fixHtml(i)}</div>
      <div class="why">${esc(i.explanation)}</div><div class="row"><button class="primary" data-act="accept">${t.accept}</button>
      <button class="ghost" data-act="dismiss">${t.dismiss}</button></div></div>`,
    )
    .join("");
  const body =
    st.status === "error" ? `<div class="err">${esc(st.error)}</div>` :
    st.status === "busy" && !items ? `<div class="empty">${t.checking}</div>` :
    items || `<div class="empty">${t.noIssues}</div>`;
  const sel = st.field.selection();
  const hasSel = !!sel && sel.end > sel.start;
  const keep = panel.querySelector(".rewrite-out")?.outerHTML ?? "";
  panel.innerHTML = `<header><b>${t.title}</b>${st.issues.length > 1 ? `<button class="primary" data-act="all">${t.acceptAll}</button>` : ""}
    <button class="x" data-act="close">×</button></header><div class="body">${body}</div>
    <div class="tones"><div class="label">${hasSel ? t.rewriteSel : t.rewrite}</div><div class="row">
    ${(["formal", "friendly", "concise", "confident"] as Tone[]).map((k) => `<button class="ghost" data-tone="${k}">${t[k]}</button>`).join("")}
    </div>${keep}</div>`;
}

panel.addEventListener("mousedown", (e) => e.preventDefault()); // keep focus (and selection) in the page field
panel.addEventListener("click", async (e) => {
  const st = active;
  if (!st) return;
  const el = e.target as HTMLElement;
  const act = el.closest("[data-act]")?.getAttribute("data-act");
  const id = el.closest("[data-id]")?.getAttribute("data-id");
  const issue = st.issues.find((i) => i.id === id);
  if (act === "close") { panelOpen = false; panel.hidden = true; return; }
  if (act === "all") return applyAll(st);
  if (act === "accept" && issue) return apply(st, issue);
  if (act === "dismiss" && issue) return dismiss(st, issue);
  const tone = el.getAttribute("data-tone") as Tone | null;
  if (tone) {
    const text = st.field.getText();
    const sel = st.field.selection();
    const range = sel && sel.end > sel.start ? sel : { start: 0, end: text.length };
    const source = text.slice(range.start, range.end);
    if (!source.trim()) return;
    const tones = panel.querySelector(".tones")!;
    tones.querySelector(".rewrite-out")?.remove();
    const out = document.createElement("div");
    out.className = "rewrite-out";
    out.innerHTML = `<div class="preview">${t.checking}</div>`;
    tones.append(out);
    const res = await send<RewriteResponse>({ type: "rewrite", text: source, tone });
    if (!res.ok) { out.innerHTML = `<div class="err">${esc(res.error)}</div>`; return; }
    out.innerHTML = `<div class="preview"></div><div class="row"><button class="primary" data-r="ok">${t.replace}</button><button class="ghost" data-r="no">${t.cancel}</button></div>`;
    out.querySelector(".preview")!.textContent = res.text;
    out.onclick = (ev) => {
      ev.stopPropagation();
      const r = (ev.target as HTMLElement).getAttribute("data-r");
      if (r === "ok" && st.field.getText().slice(range.start, range.end) === source) {
        applying = true;
        try { st.field.replace(range.start, range.end, res.text); } finally { applying = false; }
        st.issues = [];
        schedule(st, 0);
      }
      if (r) out.remove();
    };
  }
});

badge.addEventListener("mousedown", (e) => e.preventDefault());
badge.addEventListener("click", () => {
  if (!active) return;
  panelOpen = !panelOpen;
  panel.hidden = !panelOpen;
  if (active.status === "error") schedule(active, 0); // badge doubles as "retry"
  render();
});

// ---------- Page events ----------
document.addEventListener("focusin", (e) => {
  if (siteDisabled()) return;
  const field = fieldFor(e.composedPath()[0] ?? e.target);
  if (!field) return;
  mount();
  if (active?.field.el !== field.el) hideCard();
  active = stateFor(field);
  if (active.status === "idle") schedule(active, 300);
  render();
}, true);

document.addEventListener("input", (e) => {
  const st = active;
  if (!st || applying) return;
  const target = e.composedPath()[0] as Node;
  if (target !== st.field.el && !st.field.el.contains(target)) return;
  reconcile(st);
  hideCard();
  schedule(st);
  render();
}, true);

document.addEventListener("click", (e) => {
  const st = active;
  if (!st) return;
  const target = e.composedPath()[0] as Node;
  if (target !== st.field.el && !st.field.el.contains(target)) { if (!e.composedPath().includes(host)) hideCard(); return; }
  for (const i of st.issues) {
    for (const r of st.field.rects(i.start, i.end)) {
      if (e.clientX >= r.left - 1 && e.clientX <= r.right + 1 && e.clientY >= r.top - 3 && e.clientY <= r.bottom + 3) {
        return showCard(st, i, r);
      }
    }
  }
  hideCard();
  render();
}, true);

document.addEventListener("keydown", (e) => { if (e.key === "Escape") { hideCard(); render(); } }, true);
addEventListener("scroll", () => { hideCard(); render(); }, { capture: true, passive: true });
addEventListener("resize", render, { passive: true });
setInterval(() => active && render(), 750); // follow layout shifts (auto-growing editors, sidebars)

// ---------- Settings ----------
chrome.storage.sync.get(DEFAULT_SETTINGS).then((s) => {
  settings = { ...DEFAULT_SETTINGS, ...(s as Partial<Settings>) };
  t = strings(settings.explainIn);
});
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "sync") return;
  for (const [k, v] of Object.entries(changes)) (settings as unknown as Record<string, unknown>)[k] = v.newValue;
  t = strings(settings.explainIn);
  if (changes.explainIn || changes.checkStyle || changes.model) cache.clear();
  render();
});
