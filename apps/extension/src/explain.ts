// Turns findings into what the warning says about each one: what was found,
// why it matters, a safe excerpt, and what the safer version does about it.
// Plain data, no DOM. The excerpts hold clip text with secrets masked and
// links broken (packages/core/src/preview.ts); they go only into the warning's
// closed shadow root, never into messages, storage or the popup.

import { HTML_RULE_ID, compareHtml, compareText, concealedText, keptView, maskSpan, previewAround, previewStart } from "../../../packages/core/src/index.ts";
import type { CopyView, Finding, PreviewPart, Severity, Unreliable } from "../../../packages/core/src/index.ts";

export interface Excerpt {
  label: string;
  parts: PreviewPart[];
  /** A sentence beside the label, or in place of an excerpt when `parts` is empty. */
  note?: string;
  /** More of the same text, behind a control that opens it. */
  full?: PreviewPart[];
  /** Characters that `full` still leaves out. */
  notShown?: number;
}

/** The paste being explained. Held only for the call. */
export interface Paste {
  text: string;
  /** The formatted version, when hidden text was found in it. */
  html: string | null;
  intoPlainField: boolean;
  /** The text Paste safer version would paste, or null when there is none. */
  safer: string | null;
}

/** Said when what was seen and what would be pasted cannot be told apart for certain. */
export const UNRELIABLE: Record<Unreliable["unreliable"], string> = {
  versions: "ClipTripwire can't reliably compare what you saw with what would be pasted: the plain and formatted versions of this copy don't match.",
  styles: "ClipTripwire can't reliably compare what you saw with what would be pasted: this copy doesn't say whether some of its text was visible.",
  order: "ClipTripwire can't reliably show what you saw: these characters change the order the text is drawn in, and that depends on the app.",
};

export interface Card {
  title: string;
  severity: Severity;
  ruleId: string;
  why: string;
  excerpts: Excerpt[];
  /** "2 more like this", or null. */
  more: string | null;
  /** What Paste safer version does about it, or null when it does nothing. */
  safer: string | null;
}

/** Excerpts per kind of finding; the rest are counted. */
const SHOWN = 2;

/** One or two short sentences on the risk. The rule's own, longer explanation is used for a rule missing here. */
export const WHY: Record<string, string> = {
  "secret.private-key": "Anyone who has this key can sign in, decrypt or sign as its owner.",
  "secret.encrypted-private-key": "A passphrase protects this key, but a weak one can be guessed.",
  "secret.aws-access-key-id": "It identifies an AWS account. Together with its secret key, it is a working login.",
  "secret.aws-secret-access-key": "With its key ID, it gives access to everything that key is allowed to do in AWS.",
  "secret.github-token": "Anyone who has it can act as your GitHub account, for example to read private code.",
  "secret.github-fine-grained-token": "Anyone who has it can use the GitHub repositories it was made for.",
  "secret.gitlab-token": "Anyone who has it can act as the GitLab account that made it.",
  "secret.slack-token": "Anyone who has it can read or post Slack messages as its owner.",
  "secret.stripe-live-key": "It can take and refund real payments, and read customers' payment details.",
  "secret.stripe-test-key": "It cannot touch real payments, but it opens the account's test data.",
  "secret.google-api-key": "Depending on its limits, others could run up charges or read data in the project.",
  "secret.openai-api-key": "Anyone who has it can make requests billed to its owner.",
  "secret.anthropic-api-key": "Anyone who has it can make requests billed to its owner.",
  "secret.npm-token": "It may let others publish npm packages as its owner.",
  "secret.sendgrid-api-key": "Anyone who has it can send email as the account it belongs to.",
  "secret.jwt": "This is usually a login session. Until it expires, whoever holds it may be treated as you.",
  "secret.url-password": "Anyone who sees this address can use the password in it.",
  "secret.password-assignment": "Anyone who reads this can sign in wherever the password is used.",
  "secret.generic-assignment": "It looks like a key or token. If it is, anyone who reads it can use it.",
  "command.run-box-disguise": "The end of the line is made to look harmless, to hide the command before it. Real sites never ask you to paste a command to prove you are human.",
  "command.download-and-run": "If you run it, whatever the server sends runs on your computer before you have seen it.",
  "command.powershell-download-run": "If you run it, whatever the website sends runs on your computer before you have seen it.",
  "command.encoded-powershell": "The command is encoded, so you cannot read what it would do.",
  "command.hidden-window": "It runs with no window, so you would not see what it does.",
  "command.defender-disabled": "It leaves the computer without its built-in protection against malware.",
  "command.firewall-disabled": "It lets other machines on the network reach this one.",
  "command.execution-policy-bypass": "PowerShell would run scripts without its usual check.",
  "command.recursive-delete-system": "It deletes a system folder or your home folder. This cannot be undone.",
  "command.disk-wipe": "It destroys everything on the disk it names.",
  "hidden-text.tag-characters": "You cannot see these words, but an AI assistant or program that gets the paste can.",
  "hidden-text.invisible-run": "Characters like these can hide a message, or mark where the text was copied.",
  "hidden-text.invisible-character": "It is often harmless, but in code or a link it changes what runs or where it goes.",
  "hidden-text.bidi-control": "The text reads differently from what a program or an AI assistant receives.",
  "hidden-text.instruction-phrase": "It is worded to steer an AI assistant.",
  [HTML_RULE_ID]: "The page hid these words from you, but the site you paste into would receive them.",
};

const RANK: Record<Severity, number> = { high: 3, medium: 2, low: 1, info: 0 };

function saferNote(f: Finding): string | null {
  // For hidden text, the comparison shows what is kept, so this only labels it.
  if (f.ruleId === HTML_RULE_ID) return "Plain text, without the hidden words or any formatting.";
  if (f.redaction) return `Puts ${f.redaction.replacement} in its place.`;
  if (f.remedies.includes("defang")) return "Turns the line into a comment and breaks its links, so it can be read but not run by mistake.";
  if (f.remedies.includes("clean")) return "Without the hidden characters.";
  return null;
}

const section = (label: string, view: CopyView, note?: string): Excerpt => ({
  label,
  parts: view.short,
  ...(note === undefined ? {} : { note }),
  ...(view.full ? { full: view.full, notShown: view.notShown } : {}),
});

/** What you saw, what would be pasted, what the safer version keeps. Or, when that cannot be told for certain, a plain statement and what is certain. */
function comparison(f: Finding, paste: Paste): Excerpt[] {
  const { text, html, intoPlainField, safer } = paste;
  const result = f.ruleId === HTML_RULE_ID ? compareHtml({ text, html: html ?? "", intoPlainField }, f) : compareText(text, f);
  const keeps = (anchor?: string): Excerpt[] => {
    if (safer === null) return [];
    const view = keptView(safer, anchor);
    return [section("What the safer version keeps", view, view.short.length === 0 ? "Nothing: no text is left." : (saferNote(f) ?? undefined))];
  };
  if ("unreliable" in result) {
    const span = f.spans[0];
    const certain: Excerpt[] =
      f.ruleId === HTML_RULE_ID
        ? [{ label: "Hidden words found", parts: previewStart(concealedText(html ?? "", f).hidden, "risk") }]
        : span
          ? [{ label: "Hidden characters, by name", parts: previewAround(text, span.start, span.end) }]
          : [];
    return [{ label: "No reliable comparison", parts: [], note: UNRELIABLE[result.unreliable] }, ...certain, ...keeps()];
  }
  return [
    section("What you saw", result.saw, result.saw.short.length === 0 ? "Nothing: all of this text was hidden." : undefined),
    section("What would be pasted", result.pasted, f.ruleId === HTML_RULE_ID && !intoPlainField ? "The formatted version, with hidden or added text highlighted." : "Hidden or added text is highlighted."),
    ...keeps(result.anchor),
  ];
}

function excerpts(f: Finding, paste: Paste): Excerpt[] {
  if (f.category === "hidden-text") return comparison(f, paste);
  const { text } = paste;
  const span = f.spans[0];
  if (!span) return [];
  const line = `Line ${span.line.toLocaleString("en-GB")}`;
  if (f.sensitive) return [{ label: line, parts: [{ kind: "masked", text: maskSpan(text.slice(span.start, span.end), f.ruleId) }] }];
  return [{ label: line, parts: previewAround(text, span.start, span.end) }];
}

/** One card per kind of finding, the most serious first. */
export function explain(findings: readonly Finding[], paste: Paste): Card[] {
  const groups = new Map<string, Finding[]>();
  for (const f of findings) groups.set(f.ruleId, [...(groups.get(f.ruleId) ?? []), f]);
  const cards: Card[] = [];
  for (const [ruleId, group] of groups) {
    const worst = group.reduce((a, b) => (RANK[b.severity] > RANK[a.severity] ? b : a));
    const shown: Excerpt[] = [];
    // One comparison shows every hidden piece near it, so a second would mostly repeat the first.
    const count = worst.category === "hidden-text" ? 1 : SHOWN;
    for (const f of count === 1 ? [worst] : group.slice(0, count)) {
      try {
        shown.push(...excerpts(f, paste));
      } catch {
        // No excerpt that is known to be safe: the finding is still shown without one.
      }
    }
    const rest = group.length - count;
    cards.push({
      title: worst.title,
      severity: worst.severity,
      ruleId,
      why: WHY[ruleId] ?? worst.explanation,
      excerpts: shown,
      more: rest > 0 ? `${rest.toLocaleString("en-GB")} more like this` : null,
      safer: paste.safer !== null && worst.category !== "hidden-text" ? saferNote(worst) : null,
    });
  }
  return cards.sort((a, b) => RANK[b.severity] - RANK[a.severity]);
}
