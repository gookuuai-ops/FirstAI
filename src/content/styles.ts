export const CSS = `
:host { all: initial; }
[hidden] { display: none !important; }
* { box-sizing: border-box; font-family: -apple-system, "Segoe UI", Roboto, Arial, sans-serif; }
.layer { position: fixed; inset: 0; pointer-events: none; z-index: 2147483646; }
.ul { position: fixed; height: 2px; border-radius: 1px; pointer-events: none; }
.ul.spelling, .ul.grammar, .ul.punctuation { background: #e5484d; }
.ul.clarity, .ul.style { background: #3e63dd; }
.ul.tone { background: #8e4ec6; }
.ul.active { height: 3px; box-shadow: 0 0 0 2px rgba(229,72,77,.18); }
.badge { position: fixed; width: 26px; height: 26px; border-radius: 13px; pointer-events: auto; cursor: pointer;
  display: flex; align-items: center; justify-content: center; font-size: 12px; font-weight: 700; color: #fff;
  background: #15a46e; box-shadow: 0 2px 6px rgba(0,0,0,.25); user-select: none; transition: transform .12s; }
.badge:hover { transform: scale(1.1); }
.badge.errors { background: #e5484d; }
.badge.busy { background: #8b8d98; }
.badge.busy::after { content: ""; width: 12px; height: 12px; border: 2px solid #fff; border-top-color: transparent;
  border-radius: 50%; animation: spin .8s linear infinite; }
.badge.fail { background: #f59e0b; }
@keyframes spin { to { transform: rotate(360deg); } }
.card { position: fixed; width: 320px; pointer-events: auto; background: #fff; color: #1c2024; border-radius: 10px;
  box-shadow: 0 8px 28px rgba(0,0,0,.22); padding: 12px 14px; font-size: 13px; line-height: 1.45; }
.cat { font-size: 11px; text-transform: uppercase; letter-spacing: .06em; color: #60646c; margin-bottom: 6px; }
.fix { font-size: 15px; margin-bottom: 6px; }
.fix del { color: #e5484d; }
.fix ins { text-decoration: none; background: #e6f6eb; color: #18794e; padding: 1px 5px; border-radius: 4px;
  cursor: pointer; font-weight: 600; }
.why { color: #60646c; margin-bottom: 10px; }
.row { display: flex; gap: 8px; flex-wrap: wrap; }
button { border: 0; border-radius: 6px; padding: 6px 11px; font-size: 12px; cursor: pointer; font-weight: 600; }
.primary { background: #15a46e; color: #fff; }
.ghost { background: #f0f0f3; color: #1c2024; }
.panel { position: fixed; top: 16px; right: 16px; bottom: 16px; width: 360px; pointer-events: auto; background: #fff;
  color: #1c2024; border-radius: 12px; box-shadow: 0 12px 40px rgba(0,0,0,.25); display: flex; flex-direction: column;
  font-size: 13px; overflow: hidden; }
.panel header { padding: 14px 16px; border-bottom: 1px solid #ececf0; display: flex; align-items: center; gap: 8px; }
.panel header b { flex: 1; font-size: 15px; }
.panel .body { flex: 1; overflow: auto; padding: 8px 12px; }
.item { border: 1px solid #ececf0; border-radius: 8px; padding: 10px; margin: 8px 0; }
.item .fix { font-size: 14px; }
.tones { padding: 12px 16px; border-top: 1px solid #ececf0; }
.tones .label { font-size: 11px; text-transform: uppercase; letter-spacing: .06em; color: #60646c; margin-bottom: 8px; }
.preview { white-space: pre-wrap; background: #f7f7f9; border-radius: 8px; padding: 10px; margin: 8px 0; max-height: 220px; overflow: auto; }
.empty { color: #60646c; text-align: center; padding: 32px 8px; }
.err { color: #b45309; background: #fffbeb; border-radius: 8px; padding: 10px; margin: 8px 0; }
.x { background: none; font-size: 18px; padding: 0 6px; color: #60646c; }
`;
