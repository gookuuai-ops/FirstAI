const en = {
  spelling: "Spelling", grammar: "Grammar", punctuation: "Punctuation", clarity: "Clarity", style: "Style", tone: "Tone",
  accept: "Accept", dismiss: "Dismiss", remove: "Remove", acceptAll: "Accept all", title: "TidyText",
  noIssues: "Looks good. No issues found.", checking: "Checking…", rewrite: "Rewrite", rewriteSel: "Rewrite selection",
  formal: "Formal", friendly: "Friendly", concise: "Shorter", confident: "Confident",
  replace: "Replace", cancel: "Cancel", tooLong: "Text is too long to check (max 8,000 characters).",
  reload: "The extension was updated. Reload this page.", issues: (n: number) => `${n} suggestion${n === 1 ? "" : "s"}`,
};
const mn: typeof en = {
  spelling: "Үсгийн алдаа", grammar: "Дүрмийн алдаа", punctuation: "Цэг таслал", clarity: "Ойлгомж", style: "Найруулга", tone: "Өнгө аяс",
  accept: "Засах", dismiss: "Алгасах", remove: "Устгах", acceptAll: "Бүгдийг засах", title: "TidyText",
  noIssues: "Алдаа олдсонгүй.", checking: "Шалгаж байна…", rewrite: "Дахин бичих", rewriteSel: "Сонгосон хэсгийг дахин бичих",
  formal: "Албан", friendly: "Найрсаг", concise: "Товч", confident: "Итгэлтэй",
  replace: "Солих", cancel: "Болих", tooLong: "Текст хэт урт байна (дээд тал нь 8,000 тэмдэгт).",
  reload: "Өргөтгөл шинэчлэгдсэн. Хуудсаа дахин ачаална уу.", issues: (n: number) => `${n} санал`,
};
export type Strings = typeof en;
export const strings = (lang: "en" | "mn"): Strings => (lang === "mn" ? mn : en);
