/** Abstraction over the two kinds of editable fields: form controls and contenteditable roots. */
export interface Field {
  el: HTMLElement;
  getText(): string;
  /** Viewport rects covering [start, end). */
  rects(start: number, end: number): DOMRect[];
  replace(start: number, end: number, text: string): void;
  /** Current selection as text offsets, or null. */
  selection(): { start: number; end: number } | null;
}

const MIRROR_PROPS = [
  "boxSizing", "width", "height", "overflowX", "overflowY",
  "borderTopWidth", "borderRightWidth", "borderBottomWidth", "borderLeftWidth", "borderStyle",
  "paddingTop", "paddingRight", "paddingBottom", "paddingLeft",
  "fontStyle", "fontVariant", "fontWeight", "fontStretch", "fontSize", "fontSizeAdjust", "lineHeight", "fontFamily",
  "textAlign", "textTransform", "textIndent", "letterSpacing", "wordSpacing", "tabSize", "direction",
] as const;

export function isTextControl(el: Element): el is HTMLTextAreaElement | HTMLInputElement {
  if (el instanceof HTMLTextAreaElement) return true;
  if (el instanceof HTMLInputElement) return ["text", "search", ""].includes(el.type) && !el.readOnly;
  return false;
}

/** Field for <textarea> and text <input>, measured through an off-screen mirror element. */
export class ControlField implements Field {
  constructor(public el: HTMLTextAreaElement | HTMLInputElement) {}

  getText() {
    return this.el.value;
  }

  rects(start: number, end: number): DOMRect[] {
    const el = this.el;
    const cs = getComputedStyle(el);
    const box = el.getBoundingClientRect();
    const mirror = document.createElement("div");
    const ms = mirror.style as unknown as Record<string, string>;
    for (const p of MIRROR_PROPS) ms[p] = (cs as unknown as Record<string, string>)[p];
    const isInput = el instanceof HTMLInputElement;
    Object.assign(mirror.style, {
      position: "fixed",
      top: `${box.top}px`,
      left: `${box.left}px`,
      visibility: "hidden",
      pointerEvents: "none",
      whiteSpace: isInput ? "pre" : "pre-wrap",
      wordWrap: "break-word",
      overflow: "hidden",
    });
    const v = el.value;
    mirror.append(document.createTextNode(v.slice(0, start)));
    const mark = document.createElement("span");
    mark.textContent = v.slice(start, end);
    mirror.append(mark, document.createTextNode(v.slice(end) || " "));
    document.body.append(mirror);
    mirror.scrollTop = el.scrollTop;
    mirror.scrollLeft = el.scrollLeft;
    const rects = Array.from(mark.getClientRects()).filter((r) => r.width > 0);
    mirror.remove();
    // Clip to the visible area of the field.
    return rects.filter((r) => r.bottom > box.top && r.top < box.bottom && r.right > box.left && r.left < box.right);
  }

  replace(start: number, end: number, text: string) {
    const el = this.el;
    el.focus();
    el.setSelectionRange(start, end);
    // insertText keeps the browser's undo stack and fires the events frameworks listen to.
    if (!document.execCommand("insertText", false, text)) {
      el.setRangeText(text, start, end, "end");
      el.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: text }));
    }
  }

  selection() {
    const { selectionStart: s, selectionEnd: e } = this.el;
    return s == null || e == null ? null : { start: s, end: e };
  }
}

interface Segment { node: Text; start: number; }

const BLOCK = /^(P|DIV|LI|UL|OL|H[1-6]|BLOCKQUOTE|PRE|TR|TABLE|SECTION|ARTICLE|HEADER|FOOTER)$/;

/** Field for contenteditable roots. Block boundaries become "\n" in the text the model sees. */
export class EditableField implements Field {
  private segments: Segment[] = [];
  private text = "";

  constructor(public el: HTMLElement) {}

  private build() {
    const segs: Segment[] = [];
    let text = "";
    const walk = (node: Node) => {
      for (const child of Array.from(node.childNodes)) {
        if (child.nodeType === Node.TEXT_NODE) {
          const t = child as Text;
          segs.push({ node: t, start: text.length });
          text += t.data;
        } else if (child instanceof HTMLElement) {
          if (child.tagName === "BR") { text += "\n"; continue; }
          if (child.isContentEditable === false && child !== this.el) continue;
          const block = BLOCK.test(child.tagName);
          if (block && text && !text.endsWith("\n")) text += "\n";
          walk(child);
          if (block && text && !text.endsWith("\n")) text += "\n";
        }
      }
    };
    walk(this.el);
    this.segments = segs;
    this.text = text;
  }

  getText() {
    this.build();
    return this.text;
  }

  private point(offset: number, preferEnd: boolean): { node: Text; offset: number } | null {
    for (let i = 0; i < this.segments.length; i++) {
      const s = this.segments[i];
      const len = s.node.data.length;
      const inside = preferEnd ? offset > s.start && offset <= s.start + len : offset >= s.start && offset < s.start + len;
      if (inside) return { node: s.node, offset: offset - s.start };
    }
    return null;
  }

  private range(start: number, end: number): Range | null {
    this.build();
    const a = this.point(start, false);
    const b = this.point(end, true);
    if (!a || !b) return null;
    const r = document.createRange();
    r.setStart(a.node, a.offset);
    r.setEnd(b.node, b.offset);
    return r;
  }

  rects(start: number, end: number): DOMRect[] {
    const r = this.range(start, end);
    if (!r) return [];
    const box = this.el.getBoundingClientRect();
    return Array.from(r.getClientRects()).filter(
      (x) => x.width > 0 && x.bottom > box.top && x.top < box.bottom,
    );
  }

  replace(start: number, end: number, text: string) {
    const r = this.range(start, end);
    if (!r) return;
    this.el.focus();
    const sel = getSelection();
    sel?.removeAllRanges();
    sel?.addRange(r);
    if (!document.execCommand("insertText", false, text)) {
      r.deleteContents();
      r.insertNode(document.createTextNode(text));
      this.el.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: text }));
    }
  }

  selection() {
    const sel = getSelection();
    if (!sel || sel.rangeCount === 0) return null;
    const r = sel.getRangeAt(0);
    if (!this.el.contains(r.startContainer)) return null;
    this.build();
    const toOffset = (node: Node, off: number) => {
      const seg = this.segments.find((s) => s.node === node);
      return seg ? seg.start + off : null;
    };
    const s = toOffset(r.startContainer, r.startOffset);
    const e = toOffset(r.endContainer, r.endOffset);
    return s == null || e == null ? null : { start: s, end: e };
  }
}

/** Resolve an event target to a checkable field, or null. */
export function fieldFor(target: EventTarget | null): Field | null {
  if (!(target instanceof HTMLElement)) return null;
  if (isTextControl(target)) {
    if (target.closest("[data-tidytext-off]") || target.getAttribute("spellcheck") === "false" && target instanceof HTMLInputElement) return null;
    return new ControlField(target);
  }
  if (target.isContentEditable) {
    let root: HTMLElement = target;
    while (root.parentElement?.isContentEditable) root = root.parentElement;
    return new EditableField(root);
  }
  return null;
}
