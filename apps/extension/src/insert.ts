// Remembers where a paste was going, and later puts the chosen text there.
//
// Insertion tries, in order:
// 1. a synthetic paste event carrying the chosen text (and the original HTML,
//    when the text is the unchanged original), for editors that handle paste
//    themselves, as most chat and rich-text editors do; if the page calls
//    preventDefault on it, the page has inserted the text;
// 2. document.execCommand("insertText"), which keeps the undo history and
//    fires beforeinput and input events as a typed insertion does;
// 3. setRangeText for <input> and <textarea> (or adding to the end, for field
//    types without a selection), followed by an input event.

export type PasteTarget =
  | { kind: "field"; el: HTMLInputElement | HTMLTextAreaElement; start: number | null; end: number | null }
  | { kind: "editable"; el: HTMLElement; range: Range | null }
  | { kind: "none" };

export type InsertedBy = "page-paste-handler" | "execCommand" | "setRangeText" | "nothing";

function isField(el: unknown): el is HTMLInputElement | HTMLTextAreaElement {
  return el instanceof HTMLTextAreaElement || (el instanceof HTMLInputElement && /^(?:text|search|url|email|tel|password|number|)$/.test(el.type));
}

function selectionFor(el: HTMLElement): Selection | null {
  const root = el.getRootNode();
  const shadowSelection = (root as ShadowRoot & { getSelection?: () => Selection | null }).getSelection;
  return root instanceof ShadowRoot && shadowSelection ? shadowSelection.call(root) : document.getSelection();
}

export function capture(event: Event): PasteTarget {
  for (const node of event.composedPath()) {
    if (isField(node)) {
      return { kind: "field", el: node, start: node.selectionStart, end: node.selectionEnd };
    }
    if (node instanceof HTMLElement && node.isContentEditable) {
      const selection = selectionFor(node);
      const range = selection && selection.rangeCount > 0 ? selection.getRangeAt(0).cloneRange() : null;
      return { kind: "editable", el: node, range };
    }
  }
  return { kind: "none" };
}

/**
 * Puts the caret or selection back in a field. Email and number fields have no
 * selection a script can read or set (setSelectionRange throws), but the
 * browser brings their caret back by itself when they are focused.
 */
function restoreSelection({ el, start, end }: PasteTarget & { kind: "field" }): void {
  if (start !== null && el.selectionStart !== null) el.setSelectionRange(start, end);
}

/**
 * Lets go of an email or number field before the warning opens. If the field
 * still had focus, closing the dialog would hand it back with the caret at the
 * end; released first, it keeps the selection for restoreSelection's focus.
 */
export function release(target: PasteTarget): void {
  if (target.kind === "field" && target.start === null) target.el.blur();
}

/** Puts focus back where the paste was going, without inserting anything. */
export function refocus(target: PasteTarget): void {
  if (target.kind === "none") return;
  target.el.focus({ preventScroll: true });
  if (target.kind === "field") restoreSelection(target);
}

export function insert(target: PasteTarget, text: string, ours: WeakSet<Event>, html: string | null = null): InsertedBy {
  if (target.kind === "none") return "nothing";
  const { el } = target;
  el.focus({ preventScroll: true });
  if (target.kind === "field") {
    restoreSelection(target);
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
    const { start, end } = target;
    if (start !== null && end !== null && target.el.selectionStart !== null) target.el.setRangeText(text, start, end, "end");
    else target.el.value += text;
    target.el.dispatchEvent(new InputEvent("input", { bubbles: true, composed: true, inputType: "insertFromPaste", data: text }));
    return "setRangeText";
  }
  return "nothing";
}
