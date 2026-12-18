import { DEFAULT_SETTINGS, type Settings } from "../shared/types.ts";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const status = $("status");

async function load() {
  const s = { ...DEFAULT_SETTINGS, ...((await chrome.storage.sync.get(DEFAULT_SETTINGS)) as Partial<Settings>) };
  $<HTMLInputElement>("apiKey").value = s.apiKey;
  $<HTMLSelectElement>("model").value = s.model;
  $<HTMLSelectElement>("explainIn").value = s.explainIn;
  $<HTMLInputElement>("enabled").checked = s.enabled;
  $<HTMLInputElement>("checkStyle").checked = s.checkStyle;
  $<HTMLTextAreaElement>("disabledSites").value = s.disabledSites.join("\n");
  $<HTMLInputElement>("baseURL").value = s.baseURL;
}

async function save() {
  const s: Settings = {
    apiKey: $<HTMLInputElement>("apiKey").value.trim(),
    model: $<HTMLSelectElement>("model").value,
    explainIn: $<HTMLSelectElement>("explainIn").value as Settings["explainIn"],
    enabled: $<HTMLInputElement>("enabled").checked,
    checkStyle: $<HTMLInputElement>("checkStyle").checked,
    disabledSites: $<HTMLTextAreaElement>("disabledSites").value.split("\n").map((x) => x.trim()).filter(Boolean),
    baseURL: $<HTMLInputElement>("baseURL").value.trim(),
  };
  await chrome.storage.sync.set(s);
  status.textContent = "Saved.";
}

$("save").addEventListener("click", save);
$("test").addEventListener("click", async () => {
  await save();
  status.textContent = "Testing…";
  const res = await chrome.runtime.sendMessage({ type: "testKey" });
  status.textContent = res?.ok ? "✓ Key works." : `✗ ${res?.error ?? "No response"}`;
});
load();
