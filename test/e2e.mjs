// End-to-end: load the built extension in Chromium, point it at a local mock of the Messages API,
// type into a textarea and a contenteditable, and check underlines, the card, Accept, and Rewrite.
import { createRequire } from "node:module";
import http from "node:http";
import path from "node:path";
import os from "node:os";
import fs from "node:fs";
import assert from "node:assert/strict";
const { chromium } = createRequire(import.meta.url)("playwright");

const FIXES = { teh: "the", Teh: "The", recieve: "receive", "Би маргааш явсан": "Би маргааш явна" };
const requests = [];

const server = http.createServer((req, res) => {
  const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" };
  if (req.method === "OPTIONS") { res.writeHead(204, cors); return res.end(); }
  if (req.url === "/page.html") {
    res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    return res.end(`<!doctype html><meta charset="utf-8"><body style="padding:40px">
      <textarea id="ta" style="width:500px;height:120px;font:16px monospace"></textarea>
      <div id="ce" contenteditable="true" style="width:500px;min-height:80px;border:1px solid #ccc;margin-top:40px;font:16px sans-serif"></div>
    </body>`);
  }
  if (req.method !== "POST" || !req.url.startsWith("/v1/messages")) { res.writeHead(404, cors); return res.end(); }
  let body = "";
  req.on("data", (c) => (body += c));
  req.on("end", () => {
    const json = JSON.parse(body);
    requests.push(json);
    const text = json.messages[0].content;
    let out;
    if (json.system?.startsWith("You rewrite")) {
      out = { text: "Rewritten formal text." };
    } else {
      const issues = [];
      for (const [bad, good] of Object.entries(FIXES)) {
        const n = text.split(bad).length - 1;
        for (let k = 1; k <= n; k++) issues.push({ original: bad, occurrence: k, replacement: good, category: "spelling", explanation: `"${bad}" is misspelled.` });
      }
      out = { language: "en", issues };
    }
    res.writeHead(200, { "content-type": "application/json", ...cors });
    res.end(JSON.stringify({
      id: "msg_mock", type: "message", role: "assistant", model: json.model,
      content: [{ type: "text", text: JSON.stringify(out) }],
      stop_reason: "end_turn", stop_sequence: null, usage: { input_tokens: 10, output_tokens: 10 },
    }));
  });
});
await new Promise((r) => server.listen(0, r));
const base = `http://localhost:${server.address().port}`;

const ext = path.resolve("dist");
const profile = fs.mkdtempSync(path.join(os.tmpdir(), "tt-"));
const ctx = await chromium.launchPersistentContext(profile, {
  channel: "chromium",
  headless: true,
  args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`],
});
let fail = null;
try {
  let [sw] = ctx.serviceWorkers();
  if (!sw) sw = await ctx.waitForEvent("serviceworker");
  await sw.evaluate((b) => chrome.storage.sync.set({ apiKey: "sk-ant-test", baseURL: b }), base);
  for (const p of ctx.pages()) if (p.url().startsWith("chrome-extension://")) await p.close(); // onboarding tab

  const page = await ctx.newPage();
  await page.goto(`${base}/page.html`);
  const ul = page.locator("tidytext-root .ul");
  const badge = page.locator("tidytext-root .badge");

  // --- textarea ---
  await page.click("#ta");
  await page.keyboard.type("I will recieve teh parcel tomorrow and teh box.");
  await ul.first().waitFor({ timeout: 8000 });
  const first = requests.at(-1);
  assert.equal(first.model, "claude-opus-5-5");
  assert.equal(first.output_config.effort, "low");
  assert.equal(first.output_config.format.type, "json_schema");
  assert.equal(await ul.count(), 3, "three underlines");
  assert.equal(await badge.textContent(), "3");
  await page.screenshot({ path: "test-results/1-underlines.png" });

  // Click the first underline position to open its card, then Accept.
  const r = await ul.first().boundingBox();
  await page.mouse.click(r.x + r.width / 2, r.y - 6);
  const card = page.locator("tidytext-root .card");
  await card.waitFor({ state: "visible" });
  assert.match(await card.textContent(), /receive/);
  await page.screenshot({ path: "test-results/2-card.png" });
  await card.locator("button.primary").click();
  let value = await page.inputValue("#ta");
  assert.equal(value, "I will receive teh parcel tomorrow and teh box.");
  await page.waitForTimeout(300);
  assert.equal(await ul.count(), 2, "remaining underlines kept and shifted");
  const before = requests.length;

  // Panel: Accept all.
  await badge.click();
  const panel = page.locator("tidytext-root .panel");
  await panel.waitFor({ state: "visible" });
  await page.screenshot({ path: "test-results/3-panel.png" });
  await panel.locator("button", { hasText: "Accept all" }).click();
  value = await page.inputValue("#ta");
  assert.equal(value, "I will receive the parcel tomorrow and the box.");
  await page.waitForTimeout(1800);
  assert.equal(requests.length, before, "accepting served from cache, no extra API calls");

  // Panel: tone rewrite replaces the whole text.
  await panel.locator("button[data-tone=formal]").click();
  await panel.locator(".rewrite-out button.primary").click();
  assert.equal(await page.inputValue("#ta"), "Rewritten formal text.");
  await panel.locator("button.x").click();

  // --- contenteditable with Mongolian text ---
  await page.click("#ce");
  await page.keyboard.type("Би маргааш явсан. Teh end.");
  await page.waitForFunction(() => document.querySelector("tidytext-root").shadowRoot.querySelectorAll(".ul").length === 2, null, { timeout: 8000 });
  await page.screenshot({ path: "test-results/4-contenteditable.png" });
  const r2 = await ul.first().boundingBox();
  await page.mouse.click(r2.x + r2.width / 2, r2.y - 6);
  await card.locator("button.primary").click();
  assert.equal(await page.locator("#ce").innerText(), "Би маргааш явна. Teh end.");
  const mnReq = requests.find((r) => r.messages[0].content.includes("маргааш"));
  assert.ok(mnReq, "contenteditable text was checked");
  console.log(`requests sent: ${requests.length}`);
} catch (e) {
  fail = e;
} finally {
  await ctx.close();
  server.close();
}
if (fail) { console.error(fail); process.exit(1); }
console.log("e2e OK");
