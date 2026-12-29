// The paste warning, drawn in a closed shadow root (architecture 7.4) and
// shown as a modal <dialog>, which puts it in the browser's top layer above
// anything the page draws. It holds no clip text: only how many checks fired,
// their titles, severities and rule IDs. Everything is set with textContent.
//
// Screen readers: the dialog is an alertdialog named by its heading and
// described by its summary, and focus moves to Cancel when it opens, so the
// warning is announced. Escape cancels.
//
// Covering: a page can put its own element in the top layer above the dialog
// and let clicks fall through it, so that "Continue" is really "Paste
// anyway". The browser reports whether anything is drawn over the dialog
// (IntersectionObserver with trackVisibility), and a click that would paste
// counts only once the dialog has been clear for SETTLE_MS. Cancel always works.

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
  /** True while the dialog is attached, open, actually drawn and not covered. */
  visible(): boolean;
  /** Closes the dialog without a choice, e.g. when the choice was made in the popup. */
  close(): void;
}

/** How long the warning must have been in plain view before a click may paste. */
const SETTLE_MS = 300;
/** A longer gap since the last drawn frame means the page was stalled, and what is known about covering is out of date. */
const STALL_MS = 250;

// The website's look (ClipTripWire/site.css), light or dark with the system.
// The entrance moves the dialog but never fades it: visible() below treats a
// see-through warning as one the page has hidden.
const CSS = `
:host{all:initial}
dialog{color-scheme:light;--card:#fff;--soft:#f2f2f2;--ink:#171717;--on-ink:#fff;--hover:#333;--muted:#525252;--line:#cdcdcd;--shadow:#171717;--alert:#c61624;--on-alert:#fff;
  box-sizing:border-box;width:32rem;max-width:calc(100vw - 2rem);padding:22px 24px 18px;border:1px solid var(--ink);border-radius:18px;background:var(--card);color:var(--ink);font:15px/1.45 Arial,Helvetica,sans-serif;box-shadow:5px 6px var(--shadow)}
@media (prefers-color-scheme:dark){dialog{color-scheme:dark;--card:#202020;--soft:#333;--ink:#fafafa;--on-ink:#171717;--hover:#d6d6d6;--muted:#bdbdbd;--line:#4a4a4a;--shadow:#4a4a4a;--alert:#ff7a82;--on-alert:#171717}}
dialog::backdrop{background:rgba(23,23,23,.5)}
.head{display:flex;align-items:center;gap:12px}
.alert-mark{display:grid;place-items:center;flex:none;width:36px;height:36px;border-radius:50%;background:var(--alert);color:var(--on-alert)}
.mark{--bar:linear-gradient(currentColor,currentColor);width:14px;height:14px;background:var(--bar) 0 0/14px 2px,var(--bar) 0 100%/14px 2px,var(--bar) 3px 0/3px 14px,var(--bar) 8px 0/3px 14px;background-repeat:no-repeat}
h2{margin:0;font:bold 22px/1.2 Arial,Helvetica,sans-serif;letter-spacing:-.035em}
p{margin:12px 0 0;color:var(--muted)}
ul{max-height:max(9rem,calc(100vh - 25rem));overflow-y:auto;margin:14px 0 0;padding:0;list-style:none}
li{display:grid;grid-template-columns:1fr auto;gap:2px 12px;align-items:start;padding:10px 0;border-top:1px solid var(--line)}
strong{font-size:15px;line-height:1.35}
.sev{font:bold 12px/1 "Courier New",monospace;letter-spacing:.04em;text-transform:uppercase;padding:4px 7px;border-radius:5px;background:var(--soft);color:var(--ink)}
.sev.high{background:var(--alert);color:var(--on-alert)}
.sev.medium{background:var(--ink);color:var(--on-ink)}
code{grid-column:1/-1;font:12px/1.4 "Courier New",monospace;color:var(--muted);overflow-wrap:anywhere}
.buttons{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin-top:14px}
button{font:bold 14px/1.35 Arial,Helvetica,sans-serif;min-height:42px;padding:10px 15px;border-radius:9px;border:1px solid var(--ink);background:transparent;color:var(--ink);cursor:pointer}
button:hover{background:var(--soft)}
button.primary{background:var(--ink);color:var(--on-ink)}
button.primary:hover{background:var(--hover)}
button.link{border-color:transparent;padding:10px 8px;text-decoration:underline;text-underline-offset:4px}
button:focus-visible{outline:3px solid var(--alert);outline-offset:3px}
.blocked:empty{display:none}
.small{font-size:13px;padding-top:12px;border-top:1px solid var(--line)}
@media (prefers-reduced-motion:no-preference){
  @keyframes arrive{from{transform:translateY(9px)}}
  dialog{animation:arrive .25s cubic-bezier(.2,.75,.2,1)}
  button{transition:background-color .2s}
}
@media (forced-colors:active){
  .mark{forced-color-adjust:none;color:CanvasText}
  .alert-mark,.sev{border:1px solid CanvasText}
}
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
  const head = make("div", undefined, "head");
  const icon = make("span", undefined, "alert-mark");
  icon.setAttribute("aria-hidden", "true");
  icon.append(make("span", undefined, "mark"));
  head.append(icon, title);
  dialog.append(head, lead);
  if (options.note) dialog.append(make("p", options.note));

  if (count > 0) {
    const list = make("ul");
    list.setAttribute("aria-label", "Checks that fired");
    for (const f of options.findings) {
      const item = make("li");
      item.append(make("strong", f.title), make("span", f.severity, `sev ${f.severity}`), make("code", f.ruleId));
      list.append(item);
    }
    dialog.append(list);
  }

  const buttons = make("div", undefined, "buttons");
  // In the website's order: the safer version first, pasting anyway last and
  // quietest. Focus still starts on Cancel, so a stray Enter pastes nothing.
  const safer = options.safer ? make("button", options.safer, "primary") : null;
  const cancel = make("button", "Cancel", safer ? undefined : "primary");
  const anyway = make("button", "Paste anyway", "link");
  if (safer) buttons.append(safer);
  buttons.append(cancel, anyway);
  for (const b of [cancel, anyway, safer]) if (b) b.type = "button";
  dialog.append(buttons);
  dialog.append(make("p", "The page has not received this paste. It receives only what you choose to paste. Escape cancels.", "small"));

  const blocked = make("p", undefined, "blocked");
  blocked.setAttribute("role", "status");
  dialog.append(blocked);

  /** When the dialog was last reported clear of anything over it, or null while it is covered or not yet known. */
  let clearSince: number | null = null;
  let covered = false;
  const observer = new IntersectionObserver(
    (entries) => {
      const entry = entries.at(-1) as (IntersectionObserverEntry & { isVisible?: boolean }) | undefined;
      if (!entry) return;
      covered = entry.isVisible !== true;
      if (covered) clearSince = null;
      else clearSince ??= performance.now();
    },
    { trackVisibility: true, delay: 100 } as IntersectionObserverInit,
  );
  let lastFrame = 0;
  const tick = (now: number) => {
    if (done) return;
    lastFrame = now;
    requestAnimationFrame(tick);
  };
  const inPlainView = (event: Event) =>
    clearSince !== null && performance.now() - clearSince >= SETTLE_MS && event.timeStamp - lastFrame < STALL_MS;

  let done = false;
  const close = () => {
    if (done) return;
    done = true;
    observer.disconnect();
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
      if (!event.isTrusted) return;
      if (choice === "cancel" || inPlainView(event)) finish(choice);
      else if (covered) blocked.textContent = "Something on this page is covering this warning. To paste, use the ClipTripwire button in the browser's toolbar.";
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
  observer.observe(dialog);
  requestAnimationFrame(tick);

  const visible = () => {
    if (done || covered || !host.isConnected || !dialog.open) return false;
    const check = (dialog as HTMLElement & { checkVisibility?: (o: Record<string, boolean>) => boolean }).checkVisibility;
    return check ? check.call(dialog, { checkOpacity: true, checkVisibilityCSS: true, opacityProperty: true, visibilityProperty: true }) : true;
  };
  return { host, visible, close };
}
