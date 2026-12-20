// The paste warning, drawn in a closed shadow root (architecture 7.4) and
// shown as a modal <dialog>, which puts it in the browser's top layer above
// anything the page draws. It holds no clip text: only how many checks fired,
// their titles, severities and rule IDs. Everything is set with textContent.
//
// Screen readers: the dialog is an alertdialog named by its heading and
// described by its summary, and focus moves to Cancel when it opens, so the
// warning is announced. Escape cancels.

import type { Finding } from "../../../packages/core/src/index.ts";

export type Choice = "cancel" | "anyway" | "safer";

export interface WarningOptions {
  findings: readonly Finding[];
  /** Said above the findings, e.g. that only part of the clip was checked. */
  note: string | null;
  /** Label for the safer button, or null when there is no safer version. */
  safer: string | null;
  onChoice(choice: Choice): void;
}

export interface WarningHandle {
  host: HTMLElement;
  /** True while the dialog is attached, open and actually drawn. */
  visible(): boolean;
  /** Closes the dialog without a choice, e.g. when the choice was made in the popup. */
  close(): void;
}

const CSS = `
:host{all:initial}
dialog{box-sizing:border-box;max-width:min(30rem,calc(100vw - 2rem));padding:1.1rem 1.2rem 1rem;border:1.5px solid #ece6d8;border-radius:4px;background:#13120e;color:#ece6d8;font:14px/1.5 system-ui,"Segoe UI",sans-serif;box-shadow:6px 6px 0 #ff6a4d}
dialog::backdrop{background:rgba(19,18,14,.55)}
h2{margin:0 0 .35rem;font:600 .8rem/1.2 ui-monospace,Consolas,monospace;letter-spacing:.08em;text-transform:uppercase;color:#ff6a4d}
p{margin:0 0 .6rem}
ul{margin:0 0 .9rem;padding:0;list-style:none}
li{padding:.35rem 0;border-top:1px solid #3a352c}
.sev{display:inline-block;min-width:4.2rem;font:600 .7rem/1 ui-monospace,Consolas,monospace;text-transform:uppercase;color:#ff6a4d}
code{display:block;font:12px/1.4 ui-monospace,Consolas,monospace;color:#a69d8a}
.buttons{display:flex;flex-wrap:wrap;gap:.5rem}
button{font:600 13px/1.2 system-ui,sans-serif;padding:.55rem .8rem;border-radius:3px;border:1.5px solid #ece6d8;background:transparent;color:#ece6d8;cursor:pointer}
button.primary{background:#ece6d8;color:#13120e}
button:focus-visible{outline:3px solid #ff6a4d;outline-offset:2px}
.small{font-size:12px;color:#a69d8a;margin:.7rem 0 0}
`;

function make<K extends keyof HTMLElementTagNameMap>(tag: K, text?: string, className?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function randomTag(): string {
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  return `ctw-${Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("")}`;
}

export function summary(count: number): string {
  return count === 0 ? "Nothing has been pasted yet." : `${count} ${count === 1 ? "check" : "checks"} fired. Nothing has been pasted yet.`;
}

export function showWarning(options: WarningOptions): WarningHandle {
  const host = document.createElement(randomTag());
  // Inline !important beats any !important rule in the page's style sheets.
  // A page script can still change or remove the element; the content script
  // notices, keeps the paste paused and offers the choice in the popup.
  for (const [property, value] of [["display", "block"], ["visibility", "visible"], ["opacity", "1"], ["position", "static"], ["contain", "none"]] as const) {
    host.style.setProperty(property, value, "important");
  }
  const root = host.attachShadow({ mode: "closed" });
  const style = make("style", CSS);
  const dialog = make("dialog");
  dialog.setAttribute("role", "alertdialog");
  dialog.setAttribute("aria-modal", "true");
  dialog.setAttribute("aria-labelledby", "ctw-title");
  dialog.setAttribute("aria-describedby", "ctw-summary");

  const count = options.findings.length;
  const title = make("h2", "ClipTripwire paused this paste");
  title.id = "ctw-title";
  const lead = make("p", summary(count));
  lead.id = "ctw-summary";
  dialog.append(title, lead);
  if (options.note) dialog.append(make("p", options.note));

  if (count > 0) {
    const list = make("ul");
    list.setAttribute("aria-label", "Checks that fired");
    for (const f of options.findings) {
      const item = make("li");
      item.append(make("span", f.severity, "sev"), document.createTextNode(f.title), make("code", f.ruleId));
      list.append(item);
    }
    dialog.append(list);
  }

  const buttons = make("div", undefined, "buttons");
  const cancel = make("button", "Cancel", "primary");
  const anyway = make("button", "Paste anyway");
  buttons.append(cancel, anyway);
  let safer: HTMLButtonElement | null = null;
  if (options.safer) {
    safer = make("button", options.safer);
    buttons.append(safer);
  }
  for (const b of [cancel, anyway, safer]) if (b) b.type = "button";
  dialog.append(buttons);
  dialog.append(make("p", "The page has not received this paste. It receives only what you choose to paste. Escape cancels.", "small"));

  let done = false;
  const close = () => {
    if (done) return;
    done = true;
    if (dialog.open) dialog.close();
    host.remove();
  };
  const finish = (choice: Choice) => {
    if (done) return;
    close();
    options.onChoice(choice);
  };
  // Only real clicks count: a page cannot reach these buttons, but this keeps
  // a scripted click from ever choosing for the user.
  const on = (button: HTMLButtonElement, choice: Choice) =>
    button.addEventListener("click", (event) => {
      if (event.isTrusted) finish(choice);
    });
  on(cancel, "cancel");
  on(anyway, "anyway");
  if (safer) on(safer, "safer");
  dialog.addEventListener("cancel", (event) => {
    event.preventDefault();
    finish("cancel");
  });

  root.append(style, dialog);
  document.documentElement.append(host);
  dialog.showModal();
  cancel.focus();

  const visible = () => {
    if (done || !host.isConnected || !dialog.open) return false;
    const check = (dialog as HTMLElement & { checkVisibility?: (o: Record<string, boolean>) => boolean }).checkVisibility;
    return check ? check.call(dialog, { checkOpacity: true, checkVisibilityCSS: true, opacityProperty: true, visibilityProperty: true }) : true;
  };
  return { host, visible, close };
}
