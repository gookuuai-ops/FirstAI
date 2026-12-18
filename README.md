# TidyText: an AI writing assistant for Chrome

A Manifest V3 Chrome extension that checks what you type in any text box. It underlines spelling, grammar, punctuation, clarity and tone problems, and it can rewrite text in a different tone. Claude does the checking through the official Anthropic TypeScript SDK, so it handles **English and Mongolian (Cyrillic)**, including mixed text.

## Features

- Checks `<textarea>`, text `<input>` and `contenteditable` editors (Gmail, Facebook, LinkedIn, most CMSs) about 1.2 s after you stop typing.
- Colored underlines: red for errors, blue for clarity/style, purple for tone. Click an underline to get a card with **Accept / Dismiss**.
- A badge in the corner of the field shows the issue count. Click it for the side panel: all suggestions, **Accept all**, and **Rewrite**: Formal, Friendly, Shorter, Confident. A rewrite applies to the selection if there is one, otherwise to the whole field.
- Explanations and the interface in **English or Mongolian**.
- Accepting a fix reuses the existing result instead of re-checking. Results are cached per text, so re-checks are free.
- Per-site on/off from the toolbar popup. Add `data-tidytext-off` to any element to opt it out.

## Install (developer mode)

```bash
npm install
npm run build          # writes dist/
```

1. Open `chrome://extensions` and turn on **Developer mode**.
2. Click **Load unpacked** and pick the `dist/` folder.
3. The settings page opens. Paste an Anthropic API key (console.anthropic.com → API keys), click **Test key**, then **Save**.

## Settings

| Setting | Default | Notes |
|---|---|---|
| Model | Claude Opus 5.5 | Sonnet 5.5 and Haiku 5.5 are faster and much cheaper per check |
| Explanations language | English | Монгол switches the explanations and all labels |
| Clarity / style / tone | On | Off = errors only |
| Disabled sites | none | One hostname per line |
| API base URL | empty | For a proxy; also used by the e2e test |

Requests use `effort: "low"` and structured outputs (a Zod schema), so the extension always gets back clean JSON. The model returns each issue as an *exact substring + occurrence number*, not as character offsets, and the extension resolves the offsets itself (`src/shared/locate.ts`). That keeps the underlines in the right place.

## Privacy

Text goes only from your browser to `api.anthropic.com`, using your key. The key is stored in `chrome.storage.sync` in your own Chrome profile. Password fields are never read.

## Develop

```bash
npm run watch      # rebuild on change, then hit reload on chrome://extensions
npm run typecheck
npm test           # unit tests for issue location (incl. Mongolian)
npm run e2e        # loads the real extension in Chromium against a mock API
```

## Layout

```
src/background/   service worker: Claude calls (check, rewrite, test key)
src/content/      fields.ts (textarea/contenteditable offsets ↔ screen rects), index.ts (underlines, card, panel), i18n
src/shared/       types + issue location logic
src/options/      settings page   src/popup/  toolbar popup
public/           manifest, HTML, icons
```
