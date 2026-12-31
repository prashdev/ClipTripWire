// The paste warning, drawn in a closed shadow root (architecture 7.4) and
// shown as a modal <dialog>, which puts it in the browser's top layer above
// anything the page draws. For each kind of finding it shows the title, the
// severity, why it matters, a short excerpt and what the safer version does.
// The excerpts are clip text with secrets masked and links broken (explain.ts).
// Everything is set with textContent, so nothing in a paste can become markup,
// and none of it leaves this closed shadow root.
//
// Screen readers: the dialog is an alertdialog named by its heading and
// described by its summary, and focus moves to Cancel when it opens, so the
// warning is announced. Escape cancels.
//
// Covering: a page can put its own element in the top layer above the dialog
// and let clicks fall through it, so that "Continue" is really "Paste
// anyway". The browser reports whether anything is drawn over the dialog
// (IntersectionObserver with trackVisibility), and a click that would paste or
// make an exception counts only once the dialog has been clear for SETTLE_MS.
// Cancel and Undo always work.
//
// Exceptions: a rule can be ignored, or the site trusted, from here. Neither
// pastes anything: the paused paste still waits for its own choice.

import type { Card, Excerpt } from "./explain.ts";

export type Choice = "cancel" | "anyway" | "safer";

export interface WarningOptions {
  /** How many checks fired. Several can share one card. */
  count: number;
  cards: readonly Card[];
  /** Said above the findings, e.g. that only part of the clip was checked. */
  note: string | null;
  /** Label for the safer button, or null when there is no safer version. */
  safer: string | null;
  /** Whether the copy has formatting that this place could take. Some editors keep it and some get plain text. */
  formatted: boolean;
  /** Makes and undoes exceptions for this exact origin; each says whether it was saved. Null where a frame has no origin of its own. */
  site: {
    origin: string;
    ignore(ruleId: string, on: boolean): Promise<boolean>;
    trust(on: boolean): Promise<boolean>;
  } | null;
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
/** How long the question about trusting a site must be on screen before Yes counts, so that a double click cannot answer it. */
const ASK_MS = 500;

// The website's look (ClipTripWire/site.css), light or dark with the system.
// The entrance moves the dialog but never fades it: visible() below treats a
// see-through warning as one the page has hidden.
const CSS = `
:host{all:initial}
dialog{color-scheme:light;--sans:"SF Pro Display",-apple-system,BlinkMacSystemFont,"Segoe UI Variable Display","Segoe UI",system-ui,Roboto,"Helvetica Neue",Arial,sans-serif;--mono:ui-monospace,"SF Mono","Cascadia Mono",Consolas,Menlo,monospace;--card:#fff;--soft:#f4f4f6;--ink:#111113;--on-ink:#fff;--hover:#333;--muted:#5a5a60;--line:#dedee2;--edge:transparent;--alert:#c61624;--on-alert:#fff;--risk:#ffd9dc;
  box-sizing:border-box;width:36rem;max-width:calc(100vw - 2rem);padding:22px 24px 18px;border:1px solid var(--edge);border-radius:24px;background:var(--card);color:var(--ink);font:15px/1.45 var(--sans);box-shadow:0 2px 6px rgba(0,0,0,.14),0 30px 80px -10px rgba(0,0,0,.45)}
@media (prefers-color-scheme:dark){dialog{color-scheme:dark;--card:#1e1e21;--soft:#303035;--ink:#fafafa;--on-ink:#151517;--hover:#d6d6d9;--muted:#b9b9c0;--line:#48484e;--edge:#48484e;--alert:#ff7a82;--on-alert:#151517;--risk:#6d1f27}}
dialog::backdrop{background:rgba(23,23,23,.5)}
.head{display:flex;align-items:center;gap:12px}
.alert-mark{display:grid;place-items:center;flex:none;width:36px;height:36px;border-radius:50%;background:var(--alert);color:var(--on-alert)}
.mark{width:22px;height:10.4px;margin-top:2px;background:currentColor;clip-path:polygon(0 0,42.3% 0,50% 38.2%,57.7% 0,100% 0,100% 24.4%,65.4% 24.4%,50% 100%,34.6% 24.4%,0 24.4%)}
h2{margin:0;font:650 22px/1.2 var(--sans);letter-spacing:-.03em}
p{margin:10px 0 0;color:var(--muted)}
.cards{max-height:max(9rem,calc(100vh - 24.75rem));overflow-y:auto;margin:14px 0 0;padding:0;list-style:none;border-bottom:1px solid var(--line)}
.cards:focus-visible{outline:3px solid var(--alert);outline-offset:2px}
li{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:4px 12px;align-items:start;padding:12px 0 14px;border-top:1px solid var(--line)}
li>*{grid-column:1/-1}
li>strong{grid-column:1;font-size:16px;line-height:1.35}
li>.sev{grid-column:2}
li p{margin:0;line-height:1.4}
.excerpt{margin-top:5px}
.label{display:block;margin-bottom:3px;font-size:12px;font-weight:bold;color:var(--muted)}
.clip{display:block;overflow:hidden;padding:8px 10px;border-radius:8px;background:var(--soft);color:var(--ink);font:13px/1.5 var(--mono);white-space:pre-wrap;overflow-wrap:anywhere;direction:ltr;unicode-bidi:isolate}
.excerpt:has(details[open])>.clip{display:none}
.note{font-weight:normal}
summary{display:inline-block;padding:4px 2px;font-size:13px;font-weight:bold;text-decoration:underline;text-underline-offset:3px;cursor:pointer;color:var(--ink)}
summary:focus-visible{outline:3px solid var(--alert);outline-offset:1px}
details[open]>.clip{max-height:16em;overflow:auto}
details p{margin-top:4px;font-size:13px}
.clip mark{background:var(--risk);color:var(--ink);font-weight:bold;border-radius:3px;box-decoration-break:clone;-webkit-box-decoration-break:clone;padding:1px 2px}
.clip .masked{color:var(--muted);border-bottom:1px dashed var(--muted)}
.change{margin-top:5px;color:var(--ink)}
.change b,.what b{font-weight:bold}
.sr{position:absolute;clip-path:inset(50%);width:1px;height:1px;overflow:hidden;white-space:nowrap;text-transform:none}
.sev{font:600 12px/1 var(--sans);text-transform:capitalize;padding:4px 9px;border-radius:99px;background:var(--soft);color:var(--ink)}
.sev.high{background:var(--alert);color:var(--on-alert)}
.sev.medium{background:var(--ink);color:var(--on-ink)}
.buttons{display:grid;grid-template-columns:max-content minmax(0,1fr);align-items:center;gap:9px 14px;margin-top:14px}
.what{margin:0;font-size:14px;line-height:1.35}
@media (max-width:30rem){dialog{padding:18px 16px 14px}.buttons{grid-template-columns:1fr;gap:4px}.what{margin-bottom:6px}}
button{font:600 14px/1.35 var(--sans);min-height:40px;padding:9px 18px;border-radius:99px;border:1px solid var(--muted);background:transparent;color:var(--ink);cursor:pointer}
button:hover{background:var(--soft)}
button.primary{border-color:var(--ink);background:var(--ink);color:var(--on-ink)}
button.primary:hover{background:var(--hover)}
button.link{border-color:transparent;padding:10px 8px;justify-self:start;text-decoration:underline;text-underline-offset:4px}
button:focus-visible{outline:3px solid var(--alert);outline-offset:3px}
[hidden]{display:none!important}
.blocked:empty{display:none}
.rule{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:2px 12px;margin-top:4px}
.rule code{font:12px/1.4 var(--mono);color:var(--muted);overflow-wrap:anywhere}
.rule p,.end p{font-size:13px}
button.quiet{min-height:28px;padding:3px 4px;border:0;font-size:13px;text-decoration:underline;text-underline-offset:3px}
.end{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:4px 12px;margin-top:10px;padding-top:8px;border-top:1px solid var(--line)}
.end p{margin:0}
.trust{margin-top:8px;padding:12px 14px;border:1px solid var(--ink);border-radius:10px;overflow-wrap:anywhere}
.trust p{margin:0 0 10px;color:var(--ink);font-size:14px}
.trust button{margin-right:8px}
@media (prefers-reduced-motion:no-preference){
  @keyframes arrive{from{transform:translateY(9px)}}
  dialog{animation:arrive .25s cubic-bezier(.2,.75,.2,1)}
  button{transition:background-color .2s}
}
@media (forced-colors:active){
  .mark{forced-color-adjust:none;background:CanvasText}
  .alert-mark,.sev,.clip{border:1px solid CanvasText}
}
`;

function make<K extends keyof HTMLElementTagNameMap>(tag: K, text?: string, className?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}

/** An excerpt as text nodes: the risky part in <mark>, and what is not shown set apart. Never markup. */
function excerptView(excerpt: Excerpt): HTMLElement {
  const box = make("div", undefined, "excerpt");
  const clip = (parts: Excerpt["parts"]) => {
    const view = make("span", undefined, "clip");
    for (const part of parts) {
      if (part.kind !== "risk") view.append(make("span", part.text, part.kind === "masked" ? "masked" : undefined));
      // Colour alone does not tell a screen reader where the highlight is.
      else view.append(make("span", " [highlighted: ", "sr"), make("mark", part.text), make("span", "] ", "sr"));
    }
    return view;
  };
  const label = make("span", excerpt.label, "label");
  if (excerpt.note && excerpt.parts.length > 0) label.append(make("span", ` ${excerpt.note}`, "note"));
  box.append(label);
  if (excerpt.parts.length > 0) box.append(clip(excerpt.parts));
  else if (excerpt.note) box.append(make("p", excerpt.note));
  if (excerpt.full) {
    const more = make("details");
    const handle = make("summary", "Show more");
    handle.append(make("span", ` of: ${excerpt.label}`, "sr"));
    more.append(handle, clip(excerpt.full));
    if (excerpt.notShown) more.append(make("p", `${excerpt.notShown.toLocaleString("en-GB")} more characters are not shown here.`));
    box.append(more);
  }
  return box;
}

function cardView(card: Card): { item: HTMLElement; rule: HTMLElement } {
  const item = make("li");
  const severity = make("span", undefined, `sev ${card.severity}`);
  severity.append(make("span", "Severity: ", "sr"), make("span", card.severity));
  item.append(make("strong", card.title), severity, make("p", card.why));
  for (const excerpt of card.excerpts) item.append(excerptView(excerpt));
  if (card.more) item.append(make("p", card.more));
  if (card.safer) {
    const change = make("p", undefined, "change");
    change.append(make("b", "Safer version: "), make("span", card.safer));
    item.append(change);
  }
  const rule = make("div", undefined, "rule");
  rule.append(make("code", card.ruleId));
  item.append(rule);
  return { item, rule };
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

  const count = options.count;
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

  const views = options.cards.map(cardView);
  const list = make("ul", undefined, "cards");
  list.setAttribute("aria-label", "Checks that fired");
  if (options.cards.length > 0) {
    list.append(...views.map((v) => v.item));
    dialog.append(list);
  }

  const buttons = make("div", undefined, "buttons");
  // In the website's order: the safer version first, pasting anyway last and
  // quietest. Focus still starts on Cancel, so a stray Enter pastes nothing.
  // Each says beside it what it will do.
  const safer = options.safer ? make("button", "Paste safer version", "primary") : null;
  const cancel = make("button", "Cancel", safer ? undefined : "primary");
  const anyway = make("button", "Paste anyway", "link");
  const row = (button: HTMLButtonElement, id: string, does: string) => {
    const what = make("p", does, "what");
    what.id = id;
    button.setAttribute("aria-describedby", id);
    buttons.append(button, what);
  };
  if (safer) row(safer, "ctw-does-safer", "Pastes the text with the changes above.");
  row(cancel, "ctw-does-cancel", "Pastes nothing. Your clipboard stays as it is.");
  row(anyway, "ctw-does-anyway", options.formatted ? "Pastes the original text. Its formatting may be lost." : "Pastes the original text, with nothing changed.");
  for (const b of [cancel, anyway, safer]) if (b) b.type = "button";
  dialog.append(buttons);
  const end = make("div", undefined, "end");
  end.append(make("p", "The page has not received this paste. Escape cancels."));
  dialog.append(end);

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

  /** Whether a click that pastes or makes an exception may count. Says why when something is in the way. */
  const clear = (event: Event): boolean => {
    if (inPlainView(event)) return true;
    if (covered) blocked.textContent = "Something on this page is covering this warning. To paste, use the ClipTripwire button in the browser's toolbar.";
    return false;
  };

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
      if (choice === "cancel" || clear(event)) finish(choice);
    });
  on(cancel, "cancel");
  on(anyway, "anyway");
  if (safer) on(safer, "safer");
  if (options.site) addExceptions(options.site);
  function addExceptions(site: NonNullable<WarningOptions["site"]>): void {
    /** Screen readers hear each change; the same words are on screen beside Undo. */
    const heard = make("p", undefined, "sr");
    heard.setAttribute("role", "status");
    dialog.append(heard);
    const quiet = (text: string) => {
      const button = make("button", text, "quiet");
      button.type = "button";
      return button;
    };
    const failed = "This could not be saved. Reload the page and try again.";

    for (const [i, { rule }] of views.entries()) {
      const ruleId = options.cards[i]?.ruleId ?? "";
      const ignore = quiet("Ignore this rule on this site");
      const made = make("p", `Ignored on ${site.origin} from now on. `);
      const undo = quiet("Undo");
      made.append(undo);
      made.hidden = true;
      rule.append(ignore, made);
      ignore.addEventListener("click", (event) => {
        if (!event.isTrusted || !clear(event)) return;
        void site.ignore(ruleId, true).then((saved) => {
          heard.textContent = saved ? `This rule is ignored on ${site.origin} from now on. This paste still waits for your choice.` : failed;
          if (!saved) return void (blocked.textContent = failed);
          ignore.hidden = true;
          made.hidden = false;
          undo.focus();
        });
      });
      undo.addEventListener("click", (event) => {
        if (!event.isTrusted) return;
        void site.ignore(ruleId, false).then((saved) => {
          heard.textContent = saved ? "Undone. This rule is checked here again." : failed;
          if (!saved) return void (blocked.textContent = failed);
          made.hidden = true;
          ignore.hidden = false;
          ignore.focus();
        });
      });
    }

    const trust = quiet("Trust this site");
    end.append(trust);
    const panel = make("div", undefined, "trust");
    panel.hidden = true;
    const ask = make("p", `Trust ${site.origin}? ClipTripwire will stop checking pastes on this exact address until you undo it here, in the toolbar popup or in Settings.`);
    ask.id = "ctw-trust";
    const yes = make("button", "Yes, trust it");
    const no = quiet("Go back");
    const undo = quiet("Undo");
    yes.type = "button";
    yes.setAttribute("aria-describedby", "ctw-trust");
    undo.hidden = true;
    panel.append(ask, yes, no, undo);
    dialog.append(panel);
    const question = ask.textContent ?? "";
    let askedAt = 0;
    const show = (which: "nothing" | "question" | "trusted") => {
      panel.hidden = which === "nothing";
      trust.hidden = which !== "nothing";
      ask.textContent = which === "trusted" ? `You trust ${site.origin}. Pastes there are not checked from now on. This one still waits for your choice.` : question;
      yes.hidden = no.hidden = which !== "question";
      undo.hidden = which !== "trusted";
      const next = which === "nothing" ? trust : which === "question" ? no : undo;
      panel.scrollIntoView?.({ block: "nearest" });
      next.focus();
    };
    trust.addEventListener("click", (event) => {
      if (!event.isTrusted || !clear(event)) return;
      askedAt = performance.now();
      show("question");
    });
    no.addEventListener("click", (event) => {
      if (event.isTrusted) show("nothing");
    });
    yes.addEventListener("click", (event) => {
      if (!event.isTrusted || !clear(event) || performance.now() - askedAt < ASK_MS) return;
      void site.trust(true).then((saved) => {
        heard.textContent = saved ? `You trust ${site.origin}. This paste still waits for your choice.` : failed;
        if (saved) show("trusted");
        else blocked.textContent = failed;
      });
    });
    undo.addEventListener("click", (event) => {
      if (!event.isTrusted) return;
      void site.trust(false).then((saved) => {
        heard.textContent = saved ? "Undone. Pastes on this site are checked again." : failed;
        if (saved) show("nothing");
        else blocked.textContent = failed;
      });
    });
  }
  dialog.addEventListener("cancel", (event) => {
    event.preventDefault();
    finish("cancel");
  });

  root.append(style, dialog);
  document.documentElement.append(host);
  dialog.showModal();
  // A list that scrolls must be reachable with the keyboard alone.
  const reach = () => {
    if (list.scrollHeight > list.clientHeight) list.tabIndex = 0;
    for (const clip of list.querySelectorAll<HTMLElement>(".clip")) if (clip.scrollHeight > clip.clientHeight) clip.tabIndex = 0;
  };
  reach();
  for (const more of list.querySelectorAll("details")) more.addEventListener("toggle", reach);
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
