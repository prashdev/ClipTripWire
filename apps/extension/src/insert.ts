// Remembers where a paste was going, and later puts the chosen text there.
//
// Insertion tries, in order:
// 1. a synthetic paste event carrying the chosen text (and the original HTML,
//    when the text is the unchanged original), for editors that handle paste
//    themselves, as most chat and rich-text editors do; if the page calls
//    preventDefault on it, the page has inserted the text;
// 2. document.execCommand("insertText"), which keeps the undo history and
//    fires beforeinput and input events as a typed insertion does;
// 3. setRangeText for <input> and <textarea>, followed by an input event.

export type PasteTarget =
  | { kind: "field"; el: HTMLInputElement | HTMLTextAreaElement; start: number; end: number }
  | { kind: "editable"; el: HTMLElement; range: Range | null }
  | { kind: "none" };

export type InsertedBy = "page-paste-handler" | "execCommand" | "setRangeText" | "nothing";

function isField(el: unknown): el is HTMLInputElement | HTMLTextAreaElement {
  return el instanceof HTMLTextAreaElement || (el instanceof HTMLInputElement && /^(?:text|search|url|email|tel|password|)$/.test(el.type));
}

function selectionFor(el: HTMLElement): Selection | null {
  const root = el.getRootNode();
  const shadowSelection = (root as ShadowRoot & { getSelection?: () => Selection | null }).getSelection;
  return root instanceof ShadowRoot && shadowSelection ? shadowSelection.call(root) : document.getSelection();
}

export function capture(event: Event): PasteTarget {
  for (const node of event.composedPath()) {
    if (isField(node)) {
      return { kind: "field", el: node, start: node.selectionStart ?? node.value.length, end: node.selectionEnd ?? node.value.length };
    }
    if (node instanceof HTMLElement && node.isContentEditable) {
      const selection = selectionFor(node);
      const range = selection && selection.rangeCount > 0 ? selection.getRangeAt(0).cloneRange() : null;
      return { kind: "editable", el: node, range };
    }
  }
  return { kind: "none" };
}

/** Puts focus back where the paste was going, without inserting anything. */
export function refocus(target: PasteTarget): void {
  if (target.kind === "none") return;
  target.el.focus({ preventScroll: true });
  if (target.kind === "field") target.el.setSelectionRange(target.start, target.end);
}

export function insert(target: PasteTarget, text: string, ours: WeakSet<Event>, html: string | null = null): InsertedBy {
  if (target.kind === "none") return "nothing";
  const { el } = target;
  el.focus({ preventScroll: true });
  if (target.kind === "field") {
    target.el.setSelectionRange(target.start, target.end);
  } else if (target.range) {
    const selection = selectionFor(el);
    selection?.removeAllRanges();
    selection?.addRange(target.range);
  }

  const data = new DataTransfer();
  data.setData("text/plain", text);
  if (html) data.setData("text/html", html);
  const event = new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true, composed: true });
  ours.add(event);
  if (!el.dispatchEvent(event)) return "page-paste-handler";

  if (document.execCommand("insertText", false, text)) return "execCommand";

  if (target.kind === "field") {
    target.el.setRangeText(text, target.start, target.end, "end");
    target.el.dispatchEvent(new InputEvent("input", { bubbles: true, composed: true, inputType: "insertFromPaste", data: text }));
    return "setRangeText";
  }
  return "nothing";
}
