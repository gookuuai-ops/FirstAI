import { DEFAULT_SETTINGS, type Settings } from "../shared/types.ts";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

(async () => {
  const s = { ...DEFAULT_SETTINGS, ...((await chrome.storage.sync.get(DEFAULT_SETTINGS)) as Partial<Settings>) };
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  let host = "";
  try { host = tab?.url ? new URL(tab.url).hostname : ""; } catch { /* non-URL tab */ }
  $("host").textContent = host || "this site";
  $("warn").hidden = !!s.apiKey;
  const enabled = $<HTMLInputElement>("enabled");
  const site = $<HTMLInputElement>("site");
  enabled.checked = s.enabled;
  site.checked = !s.disabledSites.includes(host);
  site.disabled = !host;
  enabled.onchange = () => chrome.storage.sync.set({ enabled: enabled.checked });
  site.onchange = () => {
    const list = s.disabledSites.filter((h) => h !== host);
    if (!site.checked) list.push(host);
    s.disabledSites = list;
    chrome.storage.sync.set({ disabledSites: list });
  };
  const openOpts = () => chrome.runtime.openOptionsPage();
  $("opts").onclick = openOpts;
  $("setup").onclick = openOpts;
})();
