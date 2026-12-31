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
//    types without a selection), followed by an input event. Never into a
//    read-only or disabled field, which a normal paste leaves alone too.
//    A long text skips step 2: Chrome takes seconds over one with many lines,
//    and the page is frozen meanwhile. The cost is that Undo cannot remove it.
//
// Where the paste was not going into a text field, only the first applies.

export type PasteTarget =
  | { kind: "field"; el: HTMLInputElement | HTMLTextAreaElement; start: number | null; end: number | null }
  | { kind: "editable"; el: HTMLElement; range: Range | null }
  /** Not a text field: a board or canvas that takes pastes through a listener of its own. */
  | { kind: "page"; el: Element }
  | { kind: "none" };

/** In Chrome 159, 64 KB in 80-character lines took execCommand 0.7 s and 250 KB took 10 s; setRangeText took under 0.05 s. */
const LONG = 32 * 1024;

export type InsertedBy = "page-paste-handler" | "execCommand" | "setRangeText" | "nothing";

function isField(el: unknown): el is HTMLInputElement | HTMLTextAreaElement {
  return el instanceof HTMLTextAreaElement || (el instanceof HTMLInputElement && /^(?:text|search|url|email|tel|password|number|)$/.test(el.type));
}

function selectionFor(el: Element): Selection | null {
  const root = el.getRootNode();
  const shadowSelection = (root as ShadowRoot & { getSelection?: () => Selection | null }).getSelection;
  return root instanceof ShadowRoot && shadowSelection ? shadowSelection.call(root) : document.getSelection();
}

/**
 * What has focus inside `node`, through shadow roots the page has closed. The
 * event names only the element such a root hangs on, not the field in it.
 */
function focusedWithin(node: EventTarget | undefined): Element | null {
  let found: Element | null = null;
  try {
    while (node instanceof HTMLElement) {
      const inner: Element | null = chrome.dom.openOrClosedShadowRoot(node)?.activeElement ?? null;
      if (inner) found = inner;
      node = inner ?? undefined;
    }
  } catch {
    // The extension was reloaded or removed: go by what the event says.
  }
  return found;
}

export function capture(event: Event): PasteTarget {
  const path = event.composedPath();
  const inner = focusedWithin(path[0]);
  for (const node of inner ? [inner, ...path] : path) {
    if (isField(node)) {
      return { kind: "field", el: node, start: node.selectionStart, end: node.selectionEnd };
    }
    if (node instanceof HTMLElement && node.isContentEditable) {
      const selection = selectionFor(node);
      const range = selection && selection.rangeCount > 0 ? selection.getRangeAt(0).cloneRange() : null;
      return { kind: "editable", el: node, range };
    }
  }
  const at = inner ?? path[0];
  return at instanceof Element ? { kind: "page", el: at } : { kind: "none" };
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
  if (target.el instanceof HTMLElement) target.el.focus({ preventScroll: true });
  if (target.kind === "field") restoreSelection(target);
}

export function insert(target: PasteTarget, text: string, ours: WeakSet<Event>, html: string | null = null): InsertedBy {
  if (target.kind === "none") return "nothing";
  const { el } = target;
  if (el instanceof HTMLElement) el.focus({ preventScroll: true });
  if (target.kind === "field") {
    restoreSelection(target);
  } else if (target.kind === "editable" && target.range) {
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
  if (target.kind === "page" || (target.kind === "field" && (target.el.readOnly || target.el.disabled))) return "nothing";

  const long = target.kind === "field" && target.start !== null && text.length > LONG;
  if (!long && document.execCommand("insertText", false, text)) return "execCommand";

  if (target.kind === "field") {
    const { start, end } = target;
    if (start !== null && end !== null && target.el.selectionStart !== null) {
      // A field's own limit holds for a normal paste, so it holds here too.
      const { maxLength, value } = target.el;
      const room = maxLength < 0 ? text.length : Math.max(0, maxLength - (value.length - (end - start)));
      target.el.setRangeText(text.slice(0, room), start, end, "end");
    }
    else target.el.value += text;
    target.el.dispatchEvent(new InputEvent("input", { bubbles: true, composed: true, inputType: "insertFromPaste", data: text }));
    return "setRangeText";
  }
  return "nothing";
}
