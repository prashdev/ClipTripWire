# Architecture

This document describes how ClipTripwire will be built. Two slices exist so far: the detector core in `packages/core` with the secrets pack, its tests and its evaluation script; and the web playground in `apps/web/playground`, which runs that core in a browser tab. The rest is design. It is written before the code so that the privacy rules in [PRIVACY.md](../PRIVACY.md) and [AGENTS.md](../AGENTS.md) shape the design, rather than being retrofitted.

Every network call, permission, dependency or storage choice is a maintainer decision with an ID (D1, D2, …). Where one comes up in the text it is marked **Decision Dn**, or **Approval needed (Dn)** if it has not been decided yet. The [decision register](#decision-register) at the end records each decision's status, date and any conditions. Where the text and the register disagree, the register wins.

The companion document is [threat-model.md](threat-model.md).

---

## 1. Shape of the system

One detection engine, written once, used by every surface:

| Surface | Stage | Where the engine runs |
| --- | --- | --- |
| Web playground | 1 | In the browser tab, in a Web Worker |
| Chrome extension | 1 | In the content script of the page you are pasting into |
| Windows tray app | 2 | In the desktop process, through an embedded JavaScript engine |

The engine takes text and returns findings. It has no user interface, no storage and no network access. Each surface is a thin shell that gets text from somewhere, calls the engine, shows the findings and acts on the user's choice.

## 2. Monorepo structure

```
ClipTripWire/                 ← repository root
├─ packages/
│  └─ core/                   detector engine, rule packs, remedies
│     ├─ src/
│     │  ├─ index.ts          public exports
│     │  ├─ scan.ts           scan(): rule order, budgets, boosts, overlaps, spans
│     │  ├─ remedy.ts         applyRemedy(): redact, defang, clean, remove-lines
│     │  ├─ clean.ts          the clean and remove-lines remedies
│     │  ├─ hidden-chars.ts   which code points count as hidden
│     │  ├─ show-invisible.ts showInvisible(): hidden characters made visible
│     │  ├─ defang.ts         the defang remedy
│     │  ├─ inert-lines.ts    which commented-out lines command rules skip
│     │  ├─ engine/           matchers, validators.ts, builtins/
│     │  └─ pack/             closed schema, validation, regex-subset parser
│     ├─ rules/               rule packs as JSON (data, not code)
│     │  ├─ secrets.json      secrets: keys, tokens, passwords
│     │  ├─ commands.json     dangerous commands
│     │  ├─ hidden-text.json  invisible characters, bidi controls, phrases aimed at AI
│     │  └─ …                 pii to follow
│     ├─ fixtures/            synthetic fixtures, one module per pack
│     └─ test/
├─ apps/
│  ├─ web/playground/         playground: static HTML, CSS, and ES modules compiled by tsc
│  ├─ extension/              Chrome Manifest V3 extension
│  └─ desktop/                Windows tray app (Stage 2, not created until then)
├─ tools/
│  ├─ eval/                   corpus runner and false-positive report
│  └─ checks/                 build-time guards: no-network, regex safety, fixture hygiene
├─ eval/
│  └─ corpus/                 synthetic risky and benign clips for evaluation
├─ ClipTripWire/              landing page, published to GitHub Pages (unchanged)
└─ docs/
```

Rules for the layout:

- `packages/core` depends on nothing at runtime. No npm packages, no DOM, no Node.js APIs, no `fetch`. It is plain ES2022 so it runs in a browser, an extension content script, a Web Worker and a small embedded engine on Windows.
- Apps depend on `packages/core`. Core never imports from an app.
- Rule packs live next to the engine and ship inside each build. They are never fetched at runtime.
- `apps/desktop` is not created until Stage 2 starts.

> **Decision D1:** core written in TypeScript and compiled to plain JavaScript, with no runtime dependencies.
>
> **Decision D2:** development tooling: pnpm workspaces, the TypeScript compiler, esbuild for bundling and Node's built-in `node:test` runner. These are dev-only; none ship to users. Each adds supply-chain surface (see the threat model, section T4).
>
> **Decision D3:** the playground is built from `apps/web` into `ClipTripWire/play/` and served at `prashdev.github.io/ClipTripWire/play/` next to the landing page, through the existing gh-pages workflow. Condition: it must ship with the strict Content Security Policy in section 6.3 that blocks all outgoing connections, and the build fails if that policy is missing or weakened.

## 3. Detector core API

### 3.1 Entry points

```ts
// packages/core/src/index.ts

export function scan(input: ScanInput, options?: ScanOptions): ScanResult;

export function applyRemedy(
  text: string,
  findings: readonly Finding[],
  remedy: RemedyKind,
  options?: ScanOptions,     // used for the rescan of the remedied text
): RemedyResult;             // { text, changes, rescan }

export const rulePacks: readonly RulePackInfo[];   // id, version, ruleIds
```

The package also exports `DEFAULT_LIMITS`, `CoreError`, and the pack checks `validatePack`, `checkJsonText`, `checkRegexSubset` and `loadPack`, which the build and the tests use (section 4.5).

Both functions are pure and synchronous. Same input, same output, no side effects, nothing kept between calls. The caller owns the text and decides how long it lives.

### 3.2 Input

```ts
interface ScanInput {
  text: string;            // the clip, as plain text
  // text/html goes to scanHtml(), which returns positions in the HTML (see 3.5)
  context?: ScanContext;
}

interface ScanContext {
  surface: "playground" | "extension" | "desktop";
  destination?: "terminal" | "ai-chat" | "issue-tracker" | "chat" | "unknown";
  previous?: { text: string; ageMs: number };   // last clip, for address-swap checks
}

interface ScanOptions {
  packs?: string[];          // default: all bundled packs
  disabledRules?: string[];
  budgetMs?: number;         // default 50; see section 9
  maxChars?: number;         // default 262 144; see section 9
  hardLimitChars?: number;   // default 2 097 152; see section 9
  clock?: () => number;      // milliseconds; injectable so tests can exhaust the budget
}
```

The first slice implements `text` and `context.destination` as a type only. `html` and `previous` arrive with the rules that use them.

`destination` is a hint the surface works out locally, for example from the page's hostname in the extension. It changes severity, for instance a shell command matters more when the destination is a terminal, and it never leaves the engine.

### 3.3 Output

```ts
interface ScanResult {
  status: "complete" | "partial" | "skipped";
  findings: Finding[];
  coverage: {
    charsScanned: number;
    charsTotal: number;
    rulesRun: string[];      // rule IDs that actually ran
    rulesSkipped: { ruleId: string; reason: "budget" | "size" | "disabled" }[];
  };
  durationMs: number;
}
```

`status` is the thing that stops a partial check looking like a clean one:

- `complete`: every enabled rule ran over all of the text.
- `partial`: the size cap or time budget cut the scan short. The UI must say what was not checked.
- `skipped`: the clip was over the hard limit and was not scanned at all.

No surface may show a "no findings" message unless `status` is `complete`.

### 3.4 Finding format

```ts
interface Finding {
  ruleId: string;            // "secret.aws-access-key-id"
  packId: string;            // "secrets"
  packVersion: string;       // "0.1.0"
  category: "command" | "hidden-text" | "secret" | "pii" | "link" | "swap";
  severity: "info" | "low" | "medium" | "high";
  confidence: "low" | "medium" | "high";
  title: string;             // "Cloud access key"
  explanation: string;       // plain en-GB, from the rule pack
  spans: Span[];             // where in the text it matched
  facts: Fact[];             // non-sensitive evidence, e.g. { kind: "luhn-valid" }
  remedies: RemedyKind[];    // which remedies make sense for this finding
  sensitive: boolean;        // true for secrets and PII: drives history exclusion and masking
  redaction?: Redaction;     // present when remedies include "redact"
}

interface Span {
  start: number;             // UTF-16 code unit offset, inclusive
  end: number;               // exclusive
  line: number;              // 1-based
  column: number;            // 1-based, in UTF-16 code units
  role: "match" | "context"; // the hit itself, or surrounding text that explains it
  label?: string;            // "secret key", "hidden instruction"
}

interface Redaction {
  start: number;
  end: number;
  replacement: string;       // fixed text from the rule ID, e.g. "[redacted: aws-secret-access-key]"
}

type RemedyKind = "redact" | "defang" | "clean" | "remove-lines";
```

A finding **never contains the matched text**. It holds offsets into the text the caller already has, and the UI highlights by slicing that text in memory. The redaction replacement is built from the rule ID, never from the clip. `facts` follow the same rule. They may say "passes Luhn check", "41 invisible characters" or "decodes to a PowerShell command", but never quote content.

#### Finding metadata is sensitive

Leaving the text out of a finding is not enough. The metadata reveals content on its own:

- a rule ID says what kind of secret or personal data was on your clipboard;
- an offset and a length together can give away the exact length of a password, or which line of a config file held the key;
- a series of findings over time is a record of what you copied, and when.

So everything in a finding, including rule IDs, offsets, lengths, `facts`, counts and per-clip timings, is treated with the same care as clip content:

- **Not logged by default.** Shipped builds contain no logging of findings or any part of them: not to the console, not to a file, not to the Windows event log.
- **Not stored by default.** Except for a rule ID the user chooses to ignore on a site (D19), no finding, and nothing derived from one, is written to `chrome.storage`, `localStorage`, IndexedDB, cookies, files, the registry or a settings file.
- **Not in errors.** Errors raised by the engine carry a fixed code, such as `E_PACK_INVALID`, `E_REMEDY_UNSUPPORTED` or `E_INPUT`, and nothing else: no rule ID, offset, length or text.
- **Dropped with the clip.** A surface holds findings only while the warning is on screen, then discards them along with the clip.
- **Synthetic data is the exception.** Tests and the evaluation runner may record findings in full, because their input is synthetic (section 10).

The one possible exception in shipped builds is an opt-in diagnostic view for reporting false positives. It would be turned on by the user for one session, held in memory only, show rule IDs and timings for the current clip only, and never write anything. Copying its output would be a separate, explicit action that shows exactly what will be copied.

> **Approval needed (D17):** opt-in, memory-only diagnostic view as described above. Recommended: yes, but not before Stage 1 has a false-positive report template that needs it.

Spans are UTF-16 offsets because both JavaScript strings and Windows `CF_UNICODETEXT` are UTF-16, so the desktop app can use them unchanged. The engine guarantees that spans never split a surrogate pair. The UI widens a highlight to whole grapheme clusters when drawing it.

### 3.5 Plain text and HTML

When you copy from a web page, the clipboard often holds two versions: `text/plain` and `text/html`. A rich editor pastes the HTML one. Hidden content, such as a `display:none` span or white text, can exist in the HTML and not in the plain text.

An earlier version of this section planned to report text present in the HTML and absent from the plain text. [Measurements in Chrome](html-hidden-text-spike.md) showed that this does not work:

- **Copied by selection:** `display:none`, `visibility:hidden` and comments are not copied at all. Text hidden by colour, position, clipping, opacity or font size is in both versions.
- **Written by the page** (a copy handler or "Copy" button): hidden text can be in the HTML only, but harmless pages also make the two versions differ.

**Design:**

1. A surface that has the HTML version passes it to `scanHtml()`. The paste event provides it without `clipboardRead`.
2. A small, size-limited tokeniser in the core, with no DOM, finds text hidden by its inline styles. Chrome writes each element's computed style there, so hiding done by a style sheet is visible too.
3. The hidden text is scanned with the existing packs. High severity only if it trips a rule; low for a sentence or more that trips nothing; silent when short.
4. A difference between the two versions is never a finding by itself. Nor are `href`, alt text, `aria-label` or Windows' `StartFragment` and `EndFragment` comments.
5. Findings hold the technique and positions, never the text (section 3.4).

> **Decision D18 (approved 2026-12-28):** read `text/html` from the paste event and detect hidden text as described above. Built; results and limits are in [html-hidden-text-detector.md](html-hidden-text-detector.md). Beta 1 of 0.1.0 checked `text/plain` only; beta 2 checks both.

## 4. Rule-pack format

Rule packs are JSON. They are data, not code: a rule can choose from a fixed set of matchers and validators built into the engine, but it cannot run its own logic. A contributed rule can therefore be reviewed by reading it, and a bad rule can make the engine produce a wrong finding, but it cannot make the engine do anything else.

The format is closed. Every field, every allowed value and every limit is listed below, and the build rejects anything else (section 4.5).

```json
{
  "schema": 1,
  "pack": "secrets",
  "version": "0.1.0",
  "fixtures": "fixtures/secrets.fixtures.ts",
  "rules": [
    {
      "id": "secret.aws-access-key-id",
      "category": "secret",
      "severity": "medium",
      "confidence": "high",
      "title": "AWS access key ID",
      "explanation": "This looks like an AWS access key ID. On its own it identifies an account; next to its secret key it is a working login.",
      "match": {
        "type": "regex",
        "pattern": "\\b(?:AKIA|ASIA|ABIA|ACCA)[A-Z0-9]{16}\\b",
        "flags": ""
      },
      "validators": ["not-repetitive"],
      "boost": [
        { "when": "nearby", "rule": "secret.aws-secret-access-key", "within": 400, "severity": "high" }
      ],
      "remedies": ["redact"],
      "sensitive": true,
      "targets": { "recall": 0.9 }
    }
  ]
}
```

### 4.1 Fields

A pack has exactly five top-level fields: `schema` (the integer `1`), `pack` (lower-case letters and hyphens, at most 32 characters), `version` (semantic version), `fixtures` (the pack's fixture module, `fixtures/<name>.fixtures.ts` inside `packages/core`) and `rules` (1 to 200 rules).

Fixtures are named once per pack rather than once per rule: one module holds every positive, near-miss and known false positive for the pack, each labelled with the rule IDs it expects (section 10.1). A test fails if any rule in the pack lacks a positive or a near-miss.

Each rule has exactly these fields. Required fields are marked; every other field is optional; no other field is allowed.

| Field | Allowed values |
| --- | --- |
| `id` (required) | `category.name`, where `category` is the rule's own category; lower-case ASCII, digits and hyphens, at most 64 characters, unique across all packs |
| `category` (required) | `command`, `hidden-text`, `secret`, `pii`, `link`, `swap` |
| `severity` (required) | `info`, `low`, `medium`, `high` |
| `confidence` (required) | `low`, `medium`, `high` |
| `title` (required) | Plain text, at most 80 characters |
| `explanation` (required) | Plain text, at most 400 characters. No markup, no links, no placeholders filled from clip content |
| `match` (required) | Exactly one matcher, section 4.2 |
| `validators` | Up to 4 names from the list in section 4.3 |
| `boost` | Up to 4 entries of `{ "when": "nearby", "rule": <rule id>, "within": 1–2000, "severity": <severity> }` |
| `remedies` (required) | One or more of `redact`, `defang`, `clean`, `remove-lines` |
| `sensitive` (required) | `true` or `false`. Must be `true` for `secret` and `pii` |
| `targets` (required) | `{ "recall": 0–1 }`, section 10.4 |

### 4.2 Matcher types

There are exactly four. Each has a closed set of fields and limits.

| `match.type` | Fields | Limits | Example use |
| --- | --- | --- | --- |
| `regex` | `pattern`, `flags` | `pattern` at most 512 characters, in the subset in section 4.4. `flags` is `""` or `"i"`; the engine always adds `u` and `g` itself | Key formats, card number shapes |
| `codepoints` | `ranges`, `minRun` | Up to 64 `[start, end]` pairs of hex code points in U+0000 to U+10FFFF, with `start ≤ end`. `minRun` from 1 to 1000 | Zero-width characters, tag characters, bidi controls |
| `keywords` | `words`, `caseInsensitive`, `wholeWord` | 1 to 256 words, each 1 to 128 characters; booleans default to `false`. Matched in a single pass over the text | `iex`, `Invoke-Expression`, `-EncodedCommand`, "ignore previous instructions" |
| `builtin` | `name`, `params` | `name` from the list below; `params` may only contain the keys that detector declares, with the types it declares | See below |

Built-in detectors, each implemented and tested in `packages/core/src/engine/builtins/`. The first four are used by the secrets pack, the next five by the commands pack and `tag-text`, `invisible-chars` and `bidi-controls` by the hidden-text pack; the rest are planned and will be added with the packs that need them. Every command built-in reads at most 500 characters ahead of the word that triggers it, which keeps it linear in the length of the clip.

| `name` | What it finds | `params` |
| --- | --- | --- |
| `keyed-value` | A value assigned to a named key, as in `password=…`, `"client_secret": "…"` or `Password=…;` in a connection string. Reports the value only. Skips comparisons, placeholders, masked values, variable references and values that look like code; an unquoted value in the middle of a line must also be at least 16 characters with 3.5 bits of entropy per character | `keys`: 1–64 names; `valueClass`: `base64`, `hex`, `token` or `any`; `minLength`, `maxLength`: 1–256; `minEntropy`: 0–8 |
| `url-password` | The password in `scheme://user:password@host`, skipping placeholders and variable references | none |
| `pem-private-key` | PEM private key blocks, BEGIN to END, or to the end of the base64 body if the END line is missing | `encrypted`: `true` for passphrase-protected keys only, `false` for the rest |
| `jwt` | JSON Web Tokens whose decoded header names an algorithm | none |
| `shell-pipeline` | `curl` or `wget` piped into a POSIX shell (through `sudo`, `env` or `tee` if need be), and `bash -c "$(curl …)"` or `bash <(curl …)`. Follows quotes and line continuations | `shells`: subset of `sh`, `bash`, `zsh`, `dash`, `ksh` |
| `powershell-download` | A download (`iwr`, `irm`, `Invoke-WebRequest`, `Net.WebClient` and the like) piped into `iex`, or `iex` or `[scriptblock]::Create` whose argument downloads | none |
| `encoded-command` | `powershell` or `pwsh` with `-EncodedCommand` or any abbreviation PowerShell accepts, followed by at least 40 base64 characters that decode to UTF-16LE text. The payload is decoded only to check its form | none |
| `run-box-lure` | A line that starts with a program that runs commands, runs something, and ends in a comment that is either padded 40 or more blanks to the right or uses fixed reassuring phrases ("not a robot", "verification ID", a tick). Reports the comment | none |
| `recursive-delete` | `rm -r`, `Remove-Item -Recurse`, `rd /s` or `del /s` as the command word, aimed at `/`, the home folder, a drive root or a listed system folder. Folders below those are not matched | none |
| `tag-text` | Runs of Unicode tag characters, except the tag sequences of subdivision flags such as England's. `showInvisible` decodes a run to the text it spells for display; the finding holds only the span | `minRun`: 1–1000 |
| `invisible-chars` | Runs of zero-width and other invisible characters, joiners where neither neighbour is an emoji or a letter of a script that uses them, and variation selectors stacked two or more deep. A byte order mark at the very start is skipped | `minRun`: 1–1000; `maxRun`: 1–100000 |
| `bidi-controls` | Per line: bidirectional embedding, override and isolate controls where there is an override, a control left open or closed without an opener, or no right-to-left letter on the line. Reports first to last control, with the fact `unterminated-block` when one is left open | none |
| `mixed-script` | Words or hostnames mixing scripts, such as Latin with Cyrillic | `scope`: `identifiers` or `hostnames` |
| `url-lookalike` | Punycode hostnames and links whose visible text and target disagree | none |
| `wallet-address` | Address-shaped strings for a fixed list of currencies, with checksum where one exists | `currencies`: subset of a fixed list |
| `address-swap` | An address-shaped clip that differs from the previous clip of the same shape (desktop only) | `windowMs`: 1000–120000 |

Adding a matcher type or a built-in detector is a code change in `packages/core` with its own review, tests and update to this section. It cannot be done from a rule pack.

### 4.3 Validators

Validators run on a candidate match and can reject it or add a `fact`. The complete list lives in `packages/core/src/engine/validators.ts`. Implemented: `not-repetitive` (rejects a match where one character makes up more than half of it, such as `AKIAXXXXXXXXXXXXXXXX`) and `min-entropy` (at least 3 bits per character). Planned, with the packs that need them: `luhn`, `iban-mod97`, `base64-decodes-to-script`, `domain-is-punycode`. Like matchers, a new validator is a code change; using an existing one is a data change.

### 4.4 Regex subset

Rule regexes run on text an attacker may control, so a slow regex is an attack (threat model T1.5). Even a pattern that is not exponential can be quadratic: `\w+@` scanned across 256 Ki characters of letters with no `@` does billions of steps. So the subset is defined as an allowlist, chosen so that the work per starting position is bounded by the pattern, not by the input.

Allowed:

- literal characters, and escaped metacharacters such as `\.` and `\(`;
- character classes `[...]` and `[^...]` with ranges, and the escapes `\d \D \w \W \s \S`;
- Unicode property escapes `\p{…}` and `\P{…}` for `Script=`, `Script_Extensions=` and `General_Category=` values only;
- anchors `^`, `$`, `\b`, `\B`;
- non-capturing groups `(?:…)`, nested at most 3 deep, and alternation `|` with at most 64 branches per group;
- the quantifiers `?`, `{n}` and `{n,m}`, with `m ≤ 256`;
- a quantifier on a group only if the group contains no quantifier itself, and only up to `{0,16}`.

Rejected, with no exceptions:

- the unbounded quantifiers `*`, `+` and `{n,}`;
- capturing groups and named groups;
- backreferences, lookahead and lookbehind;
- `.` (write the character class you mean);
- flags other than `i`;
- any syntax not in the allowed list, including syntax added to JavaScript in future.

### 4.5 How the build rejects a pack

`tools/checks/rule-packs` runs on every build and in CI, before bundling. It is written for this project and uses no dependencies beyond the D2 toolchain. A pack is rejected, and the build fails with the pack, rule and field named, if any step fails:

1. **Strict JSON.** The file parses as JSON with no duplicate keys.
2. **Closed schema.** Every field is one listed in 4.1 and 4.2, every enumerated value is in its list, every length, count and range is within its limit. Unknown fields are errors, not warnings.
3. **Known names.** Every `builtin` name, `params` key, validator, remedy and `boost.rule` refers to something that exists.
4. **Regex allowlist.** The pattern is parsed by the project's own parser for the subset in 4.4. Anything the parser does not recognise is rejected. It does not ask whether JavaScript accepts the pattern; it asks whether the pattern is inside the subset.
5. **Compiles.** The pattern compiles with the `u` flag.
6. **Worst-case timing.** Each pattern runs against generated adversarial inputs at the full-scan size limit (section 9) and must finish within its time limit.
7. **Fixtures.** The pack's fixture module exists, every rule has a positive and a near-miss in it, the module passes fixture hygiene (10.2), and the rule tests pass (10.1).
8. **Consistency.** `sensitive` is `true` for `secret` and `pii`; IDs are unique across packs.

In the first slice there is no separate build step yet. Steps 1 to 5 and 8 are `checkJsonText` and `validatePack` in `packages/core/src/pack/`, run on every pack by `packages/core/test/pack.test.ts`, which also checks that deliberately broken packs are rejected. Step 6 is `packages/core/test/limits.test.ts`, which runs every rule over adversarial inputs at the full-scan size limit. Step 7 is `secrets.test.ts`, `commands.test.ts`, `hidden-text.test.ts` and `fixture-hygiene.test.ts`, which also fails if any core source file holds a raw invisible or bidi character instead of an escape. `tools/checks/rule-packs` will wrap the same functions when the build exists.

As a second line of defence, the engine refuses at load any rule whose matcher type, built-in name or validator it does not recognise, and raises `E_PACK_INVALID` instead of skipping it silently.

### 4.6 Versioning

Each pack has a semantic version. A change that can add findings on text that previously had none, or remove them, is a minor version bump and must come with an updated evaluation report (section 10). Packs are bundled at build time. There is no runtime update channel.

> **Decision D4:** no remote rule-pack updates. New rules reach users only through a normal release of each app. The alternative, fetching packs at runtime, is a network call and a way to change behaviour without a release, and is not allowed.

## 5. Explaining, highlighting and offering a safer paste

Every surface follows the same pattern when a scan has findings:

1. **Say what fired.** Show `title`, and `explanation` in plain words. Show the rule ID in small text so people can report it.
2. **Show where.** Highlight each `match` span in the clip. For `sensitive` findings, the highlight is **masked by default**: the rule's short name and the length, for example `[aws-secret-access-key, 40 characters]`, with no character of the secret shown, and a control to reveal it. This stops the warning itself putting a secret on screen during a screen share.
3. **Show what was checked.** If `status` is not `complete`, say which part was not checked and why.
4. **Offer choices.** Always *Cancel* and *Paste anyway*. Then each remedy listed in the findings, previewed as a diff before it is used.

### 5.1 Remedies

```ts
interface RemedyResult {
  text: string;               // the new clip
  changes: { start: number; end: number; replacement: string; ruleId: string }[];
  rescan: ScanResult;         // the new text, scanned again
}
```

| Remedy | What it does | Example |
| --- | --- | --- |
| `redact` | Replaces each match span with a fixed placeholder naming the rule | `AWS_SECRET_ACCESS_KEY=[redacted: aws-secret-access-key]` |
| `defang` | Makes commands and links inert but readable: comments out each line holding a command finding, rewrites `https://` to `hxxps://` and `.` in hosts to `[.]`, and wraps `\|`, `;`, `&`, `<`, `>`, the backtick and `$(` in brackets so that shells which do not treat `#` as a comment (zsh with interactive comments off, cmd) still run nothing | `# curl -fsSL hxxps://get-fix[.]example[.]invalid/install.sh [\|] sudo bash` |
| `clean` | Removes invisible characters (zero-width, tag characters, bidi controls) and, for HTML-only text, drops it. A span made only of hidden characters is removed whole; in a span with visible text between bidi controls, only the controls, tag and invisible characters go, so emoji joiners survive | `Looks good to me. Small nit on line 12…` |
| `remove-lines` | Drops whole lines that contain a match, with their line break | A line telling an AI assistant to ignore its instructions |

Rules for remedies:

- Redaction never keeps a partial secret. No "last four characters" in redacted output.
- `applyRemedy` always rescans its output and returns the result. The UI shows that rescan, so the user can see whether the cleaned version is actually clean.
- Remedies are idempotent: applying one twice gives the same text as applying it once.
- Homoglyphs are flagged but never auto-replaced, because guessing the "intended" character can change meaning.
- Command rules skip a line that starts with `#` and holds none of the characters defang brackets. That is what makes defanged text scan clean and defang idempotent, and it keeps commented-out lines in scripts quiet. A commented line that would still run something in zsh or cmd, such as `# x ; curl … | bash`, is checked as usual.
- Defanged text is for reading and sharing. It is not a promise that every shell will run nothing.

### 5.2 Severity and interruption

| Severity | Playground | Extension | Desktop |
| --- | --- | --- | --- |
| high | Shown | Paste paused, choice required | Notification with actions |
| medium | Shown | Paste paused, choice required. Badge only in Quiet mode | Notification |
| low | Shown | Badge only, paste goes through. Paused in Strict mode | Tray icon change only |
| info | Shown | Not shown | Not shown |

The extension has three modes, chosen in settings and stored as `mode` in `chrome.storage.local` (D6): **Strict** pauses for low, medium and high, **Balanced** for medium and high, and **Quiet** for high only. Balanced is the default, and what a missing or unknown value means, so settings from before modes behave as they did. A mode decides only between pausing and the badge: the same rules run in each, ignored rules are dropped first, and a trusted site is not checked in any.

In the extension, a paste that could not be fully checked is always paused, whatever was found and whatever the mode. A paused paste also lists its low findings. Beta 1 of 0.1.0 paused for every severity; beta 2 corrects this.

## 6. Data flow

### 6.1 Diagram

```mermaid
flowchart LR
  subgraph DEVICE["Your device (trust boundary)"]
    direction LR
    CB[("System clipboard")]
    subgraph SURF["Surface: playground tab, extension content script or tray app"]
      IN["Get text<br/>(paste event, textarea or clipboard listener)"]
      CORE["packages/core<br/>scan() / applyRemedy()<br/>pure, no I/O"]
      UI["Warning UI<br/>(masked highlights, choices)"]
    end
    DEST["Destination<br/>(the page or app you paste into)"]
    SET[("Settings<br/>rule toggles, per-site switches<br/>no clip content")]
    CB --> IN --> CORE --> UI
    UI -->|"your choice:<br/>original, remedied or nothing"| DEST
    UI -.->|"rule IDs, toggles only"| SET
  end

  GHP["GitHub Pages<br/>(static files)"]
  CWS["Chrome Web Store<br/>(extension updates)"]
  GHP -->|"HTML, CSS, JS<br/>download only"| SURF
  CWS -->|"signed update package<br/>download only"| SURF
```

### 6.2 What the diagram shows

The only arrows that cross the device boundary point **inwards**: the playground's static files and extension updates arriving. No arrow carries clip content outwards. There is no arrow to an API, a model, an analytics service or a ClipTripwire server, because none of those exist.

Clip content touches exactly three things: the surface that read it, the engine, and the destination you chose. Settings never contain clip content.

The destination receives the clip because you pasted it there. That is the user's decision, not ClipTripwire's, and it is the same as without ClipTripwire.

### 6.3 How this is enforced, not just promised

A diagram is a claim. These checks make it hard to break without noticing:

| Check | What it catches |
| --- | --- |
| `tools/checks/no-network` scans the built bundles of `packages/core`, the content script and the playground for `fetch`, `XMLHttpRequest`, `WebSocket`, `EventSource`, `navigator.sendBeacon`, `importScripts` and dynamic `import()` of URLs. The build fails on any match outside an allowlist, which is empty today. | A network call added by a contributor or a dependency |
| Core test harness replaces all network globals with functions that throw | A network call that slipped past the static check |
| Playground ships with a Content Security Policy in a `<meta>` tag: `default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'none'; form-action 'none'; base-uri 'none'`. GitHub Pages cannot set response headers, so a meta tag is the only option; it does not support `frame-ancestors`. A build check fails unless this exact policy, or a stricter one, is the first element in `<head>`, before any script or stylesheet (D3) | The browser itself refuses any outbound connection from the page |
| The no-network check also flags top-level navigation built from page data (`location` assignments, `window.open`, links with computed `href`), which a CSP in a meta tag cannot block | Exfiltration by navigating away with data in the URL |
| Extension pages (popup, options) use the CSP `default-src 'self'; connect-src 'none'` in the manifest | The same, for extension pages |
| Canary test: a fixture contains a unique marker string; tests run every surface and fail if the marker appears in any log, error or stored setting | Clip content leaking into logs, errors or storage |
| Zero-write test: with default settings, scanning a fixture that trips every rule must produce **no** calls to `console`, `chrome.storage`, `localStorage`, IndexedDB or the desktop settings and log APIs | Finding metadata leaking (section 3.4), which a text marker cannot catch |

The content script runs in the page's origin, so the extension's CSP does not cover it. The static no-network check and the canary test are what protect it.

**Overlapping findings.** `scan` resolves overlaps within a category only, so a password inside a download command is reported as well as the command. Where a command highlight holds a sensitive match, the playground masks that match inside the command's highlight, so masking does not depend on which highlight is drawn.

**Safer copies in the playground.** The playground offers Copy redacted, Copy defanged and Copy cleaned, each enabled only when a finding offers that remedy. The worker redacts secrets first and then applies defang or clean to the rescanned text, so no safer copy carries a secret it found. No copy applies `remove-lines`.

**Hidden text in the playground.** A hidden-text highlight would draw as nothing, so the playground draws `showInvisible`'s version instead: `[tag text: "…"]` for tag characters and `[ZWSP]`, `[RLO]` or `[16 invisible characters]` for the rest. Like any highlight, it is built from the caller's text on demand and never stored. The playground's engine host passes a time budget of 200 ms, just under the worker's 250 ms stop; the engine's 50 ms default is for the extension's synchronous paste handler.

**Playground, as built.** `tools/checks/playground.ts` holds the CSP check, an HTML check (no inline script or style, no event-handler attributes, no external resources, no forms or frames) and the no-network check for playground source and every shipped script. `tools/build/playground.ts` runs them on its output and fails the build on any issue; the Pages workflow runs the type-check, the tests and that build, and publishes nothing if any fails. There is no bundler: `tsc` emits the playground and the core as ES modules, and the build rewrites the rule pack's JSON import into a generated script, because browsers fetch JSON modules under `connect-src`, which is `'none'`. The canary and zero-write tests are `apps/web/playground/test/canary.test.ts`: the marker sits inside a secret in the "secret in a log" sample and must not appear in any engine response, error, status text, finding view or masked highlight.

One gap: the engine runs in a Web Worker, and a dedicated worker loaded from a URL takes its CSP from its own HTTP response, not from the page. GitHub Pages sends no CSP header, so the worker has no policy of its own. The static no-network check over the shipped worker code is what covers it.

## 7. Chrome extension

### 7.1 Constraints that shape the design

- **No background clipboard monitoring.** Manifest V3 extensions have no reliable way to watch the system clipboard. The service worker is short-lived and has no DOM. `navigator.clipboard.readText()` needs a focused document and user activation. The extension checks text at the moment you paste into a web page, and when you ask it to. It does not try to work around this.
- **Decide synchronously.** A `paste` event handler must call `preventDefault()` before it returns, or the page receives the text. So the content script runs the engine synchronously, inside the paste handler, with a tight budget (section 9). If the budget runs out before the check finishes, it pauses the paste and finishes the check rather than letting it through unchecked.
- **Re-inserting text.** After the user chooses, the extension inserts the chosen text into the focused field: `setRangeText` for `<input>` and `<textarea>`, and `document.execCommand("insertText")` for `contenteditable`. Some editors draw their own text and ignore both. For those, the extension puts the chosen text on the clipboard (`navigator.clipboard.writeText`, allowed because the user just clicked) and asks the user to paste again. That second paste is not checked twice.
- **Pages see the paste anyway.** The page you paste into receives whatever you choose to paste. The extension protects against pasting the wrong thing, not against the page you deliberately pasted into.
- **Drag and drop** is a separate event (`drop`) and is out of scope for the first release.

### 7.2 Minimum permissions

| Permission | Why | Warning Chrome shows |
| --- | --- | --- |
| `storage` | Settings: which rules are on, which sites are enabled | None |
| `activeTab` | Run a one-off check in the current tab when you click the toolbar button | None |
| `scripting` | Inject the content script into sites you have enabled | None on its own |
| `optional_host_permissions: ["https://*/*", "http://*/*"]` | Requested **at runtime, per site**, when you turn ClipTripwire on for that site, or for all sites if you choose | "Read and change your data on [site]", shown only when you grant it |

The manifest also declares a background service worker and an options page, neither of which adds a permission. The worker registers the content script again after an update, which clears registered scripts ([spike](extension-spike.md), P9), and sets the toolbar badge. The badge (`chrome.action`) and reloading a tab (`chrome.tabs.reload`) need no permission.

Not requested, ever, without a separate decision:

- `clipboardRead`. Chrome shows the warning "Read data you copy and paste", and the paste event already provides the text.
- `<all_urls>` or any host permission at install time.
- `tabs`, `history`, `webRequest`, `cookies`, `downloads`, `nativeMessaging`.
- `storage.sync`. It syncs settings through your Google account. Settings use `chrome.storage.local` only.

> **Decision D5:** permission model: `storage`, `activeTab`, `scripting`, and optional per-site host permissions granted at runtime, subject to the prototype check in section 7.3. The alternative, a content script on all sites from install, would protect more pastes by default but shows the broadest warning Chrome has and makes a compromised update far more damaging (threat model T3).
>
> **Decision D6:** extension settings stored in `chrome.storage.local`: enabled rules, per-site switches, severity preferences. No clip content, no history.

### 7.3 Prototype check before Stage 1 is built

The design above depends on assumptions about Chrome that have not been tested. Before any extension code is written for release, a throwaway prototype must show that the minimum permission model (D5) can intercept a paste before it reaches the page. The prototype lives on a separate branch, is never published, and uses only local test pages and synthetic fixtures. (In practice the spike's code became the base of the Step 9 MVP and was merged with it; see [`docs/extension-spike.md`](extension-spike.md).)

Set-up: a manifest with only `storage`, `activeTab`, `scripting` and optional host permissions. Host access is granted at runtime with `chrome.permissions.request` for a local test origin. The content script is registered with `chrome.scripting.registerContentScripts` at `document_start` in the isolated world, and adds a capture-phase `paste` listener on `window`.

| # | Question | Pass condition |
| --- | --- | --- |
| P1 | Does the listener run before the page's own paste listeners, including one the page registers on `window` in capture phase from an inline script in `<head>`? | Ours runs first in every case tested |
| P2 | Is the pasted text readable from `event.clipboardData` without `clipboardRead`? | Yes, for both `text/plain` and `text/html` |
| P3 | Does `preventDefault()` stop the text landing in `<input>`, `<textarea>`, `contenteditable`, an input inside an open shadow root, and at least two common code and rich-text editors? | Nothing is inserted in any of them; editors that fail are listed by name |
| P4 | Do keyboard paste, the context-menu Paste and "Paste as plain text" all fire the listener? | All three |
| P5 | Does it work in same-origin iframes, cross-origin iframes the user has granted, and `about:blank` or `srcdoc` frames? | Behaviour recorded for each; gaps listed |
| P6 | After the user chooses, does re-inserting text with `setRangeText` or `execCommand("insertText")` fire `input` events that frameworks such as React notice? | The page's state updates as if the user had pasted |
| P7 | When access is granted on a tab that is already open, does protection start without a reload? | Recorded; if a reload is needed, the UI must say so |
| P8 | With `activeTab` only (no host permission), does clicking the toolbar button and injecting a listener protect the next paste in that tab? | Recorded, including when the grant expires |
| P9 | Does the registered script survive a browser restart and an extension update? | Yes |
| P10 | How long does a synchronous scan take inside the handler for fixtures of 1 KB, 64 KB and 256 KB? | Within the budget in section 9, or the budget is revised |

The results, including failures, are written up in [`docs/extension-spike.md`](extension-spike.md) (first run: 2026-12-20, Edge only). If P1 to P3 fail, Stage 1 does not proceed with this design. The permission model goes back to the maintainer as a new decision rather than being widened quietly.

### 7.4 Other extension rules

- The warning UI lives in a closed shadow root, so page styles cannot break it and page scripts cannot read it through `element.shadowRoot`.
- For each kind of finding, the warning shows its title, severity, a short reason, an excerpt and what the safer version changes. Excerpts come from `previewAround()` in the core, which returns plain strings: secrets are masked to rule name and length whichever packs are on, values that look like credentials are hidden, links are broken, and invisible characters are named or counted. They are drawn with `textContent`. If a safe excerpt cannot be made, the finding is shown without one.
- For hidden text, the warning compares what you saw, what would be pasted and what the safer version keeps (`compareHtml()` and `compareText()`). The pieces of the HTML are matched in order against the plain text. If they do not match, match in more than one way where it matters, or a style leaves it open whether text was visible, the warning says that no reliable comparison can be made and shows only what is certain. A secret masked in one view is masked in the others, even when hidden words break it up. A link whose text names another site is shown with its real address, but only beside hidden text: a mismatched link is not a finding of its own.
- **Paste anyway** offers the page both versions of a formatted copy, as an ordinary paste would. An editor that does not handle paste events itself gets plain text, so the warning says the formatting may be lost. The safer version is always plain text.
- Clip content is never written to the DOM outside that shadow root, never put in an attribute and never sent with `postMessage`.
- The content script does not message clip content to the service worker. Everything happens in the content script. Its only message is `{ kind }`, one of `"paused-hidden"`, `"noticed"` or `"cleared"`, asking for the toolbar badge, and the build fails on any other message.
- The popup reads the page state through `chrome.scripting.executeScript` in the isolated world: whether protection started at page load, and the titles, severities and rule IDs of a paused paste. Never the text.
- If the page hides, covers or removes the warning, in the page itself or in a frame, the paste stays paused and the popup offers the choice ([Step 9](extension-mvp.md)). A click in the warning that would paste is ignored while anything is drawn over it.
- If a check crashes, the paste is paused, never let through. The warning says so in fixed words; the error is dropped unread, because it could hold clip text.
- `http` and `https` versions of a site are separate: each has its own access, registration and entry in settings.
- **Exceptions (D19).** The user can ignore one rule on one site, or trust a site. Each is keyed by exact origin (scheme, host and port), read from the frame's own `window.origin`; a sandboxed frame has none and is offered neither. An ignored rule still runs, and its findings are dropped afterwards, so no other rule changes. On a trusted origin the paste is not read. The controls in the warning have the same guard against covered and scripted clicks as **Paste anyway**, trusting asks for a second click, and neither control pastes. Until settings have loaded, and if they are malformed, everything is checked. Turning a site off removes its exceptions.
- No remote code. Manifest V3 forbids it anyway, and the CSP blocks it.

## 8. Windows tray app (Stage 2)

The same `packages/core` bundle runs in the desktop app unchanged. That is the reason core is plain ES2022 with no DOM and no Node.js APIs.

### 8.1 How text reaches the engine

- Register with `AddClipboardFormatListener` and handle `WM_CLIPBOARDUPDATE`. No polling.
- Before reading anything, check for the formats other apps use to opt out: `ExcludeClipboardContentFromMonitorProcessing` and `Clipboard Viewer Ignore`. If either is present, do not read the clip at all.
- Read `CF_UNICODETEXT`, and `HTML Format` if present (section 3.5).
- Keep the previous clip in memory only, for address-swap detection, and discard it after a short window (initially 60 seconds). It is never written to disk.

### 8.2 What it can and cannot do

The desktop app sees the clip when you **copy**, not when you paste, because Windows has no hook to intercept a paste in another app. So it warns at copy time, with a notification offering *Redact*, *Defang*, *Clean* or *Clear clipboard*. Choosing one replaces the clipboard content. When ClipTripwire writes a sensitive clip back, it sets `CanIncludeInClipboardHistory = 0` and `CanUploadToCloudClipboard = 0`.

It cannot remove the original from Windows clipboard history if that was already recorded when you copied. The notification will say so, and can offer a button to clear Windows clipboard history, which only runs when you press it.

### 8.3 Shell and engine choice

To be decided at the start of Stage 2, with a written comparison of binary size, memory, startup time and how auditable each is. Candidates:

- a Rust shell embedding a small JavaScript engine (for example QuickJS) to run core;
- Tauri, running core in a hidden WebView2 window;
- .NET, with an embedded JavaScript engine.

> **Decision D7:** desktop shell and runtime are chosen at Stage 2. Condition: the written comparison (size, memory, startup time, auditability, and how each handles the clipboard formats in 8.1) is finished and reviewed before Stage 2 starts. Keeping core free of DOM and Node.js APIs preserves all three options until then.
>
> **Decision D8:** desktop clip history is off by default. When turned on, it is kept in memory only for the first release, with sensitive clips excluded. Writing history to disk, which would need encryption at rest such as Windows DPAPI, is a separate later decision.
>
> **Decision D9:** no update checks in the first desktop release. Users update by downloading from GitHub Releases. If update checks are proposed later, they would be opt-in, send only the app version, and need a new decision. Condition: document how users learn about security fixes (section 8.4).
>
> **Decision D10:** the desktop app is signed before its first public release. Condition: no spending commitment yet. Free routes for open-source projects, for example the SignPath Foundation programme, are evaluated alongside paid certificates and signing services, and any cost comes back as a separate decision.

### 8.4 How users learn about security fixes

With no update checks (D9), nothing in ClipTripwire contacts a server to say a fix is available. Fixes reach users this way instead:

| Surface | How a fix arrives | How users hear about it |
| --- | --- | --- |
| Playground | Every page load fetches the current version from GitHub Pages | Nothing to do |
| Chrome extension | The Chrome Web Store updates installed extensions automatically | The release notes and advisory below |
| Desktop app | The user downloads the new version | The channels below, plus the in-app reminder |

Channels, set up before the first release of each surface:

- **GitHub Security Advisories** on the repository for every security fix, with the affected versions, what to do and the CVE where one is assigned. This is the main channel.
- **GitHub Releases**, with security fixes listed first and labelled as security fixes.
- **Watching the repository.** SECURITY.md explains how to watch for releases and security advisories only (Watch, then Custom). GitHub sends the notifications; ClipTripwire never learns who is watching.
- **The landing page**, which will carry a short notice for any fix rated high or critical. This is a website change and will be proposed separately when the first release exists.
- **In the desktop app**, an About panel shows the version, build date and the address of the releases page, as static text. When the build is more than 90 days old by the device's own clock, the tray menu shows "This version is over 3 months old: check for security fixes". This needs no network access.

## 9. Performance limits

Clips are usually small, but an attacker, or an accident like copying a whole log file, can make them very large. All numbers below are **initial targets**, to be measured in Stage 0 and adjusted. None of them has been measured yet.

| Limit | Initial target | What happens at the limit |
| --- | --- | --- |
| Typical clip (under 10 KB) | Scan in under 5 ms on a mid-range laptop | n/a |
| Synchronous budget in the extension's paste handler | 50 ms | Pause the paste, finish the check, then offer choices |
| Largest clip checked inside the extension's paste handler | 64 KiB | Larger clips are always paused, checked in full and, if clean, put back by the extension (measured in the [spike](extension-spike.md): 64 KB in 13 to 23 ms, 256 KB in about 100 ms) |
| Full-rule scan size (`maxChars`) | 262 144 UTF-16 code units (256 Ki) | Regex rules stop there; `status: "partial"` |
| Cheap linear checks (invisible characters, bidi, command keywords) | Run over the whole clip up to the hard limit | n/a |
| Hard limit | 2 097 152 code units (2 Mi) | No scan; `status: "skipped"`; UI says "too large to check" |
| Per-scan time limit (playground Web Worker, desktop) | 250 ms | Worker stopped; `status: "partial"` with the rules that did not finish |

Design points:

- Rules run cheapest first: code-point scans, then keywords, then regexes, then validators. If the budget runs out, the cheap checks with the highest value have already run.
- The playground runs the engine in a Web Worker so the page never freezes and a runaway scan can be stopped with `terminate()`.
- The extension cannot easily start a Worker from a content script, because the page's origin applies. So it relies on the regex subset (section 4.4), the size caps and the time budget checks between rules. Within a single rule, linear-time regexes are what keep it bounded.
- A padded clip, with a payload after the full-scan limit, is reported as `partial`, never as clean. The command and invisible-character checks still cover the whole clip up to the hard limit.

## 10. Testing and evaluation

All test data is synthetic, under the rules in [AGENTS.md](../AGENTS.md#test-fixtures). No real secrets, real personal data, scraped code or live malicious commands, including revoked or defanged real ones.

### 10.1 Rule tests

Every rule ships with at least one positive fixture (text it must flag, with the expected spans) and one negative fixture (near-misses it must not flag). Each pack's fixtures live in one TypeScript module named by the pack's `fixtures` field, such as `packages/core/fixtures/secrets.fixtures.ts`. A fixture is `positive`, `negative` or `known-false-positive`; the last kind records text the rules flag wrongly on purpose and must say why, so the trade-off is written down rather than hidden. Fixtures are TypeScript rather than text files so that secret-shaped values can be assembled from parts at test time. The rule tests check:

- every positive fixture produces the expected finding, with spans on the right characters;
- no negative fixture produces that rule's finding;
- spans are in bounds and never split a surrogate pair;
- each listed remedy, applied to the positive fixture, removes the finding on rescan;
- each remedy is idempotent.

A pack that adds a rule without both fixtures fails the build.

### 10.2 Fixture hygiene

`tools/checks/fixtures` runs in CI and fails if a fixture:

- lacks the `SYNTHETIC` header comment;
- has an email or URL outside `example.com`, `example.org`, `example.net`, `.example`, `.test` or `.invalid`;
- has a card number that is not on the allowlist of payment providers' published test numbers;
- has a UK National Insurance number without the reserved `QQ` prefix;
- has a secret-shaped string that is not a vendor-documented example, or that is not assembled at test time from parts. Assembly is used for formats that would trip GitHub push protection; the file says so in a comment.

> **Decision D11:** run an open-source secret scanner (for example gitleaks) in CI over the whole repository, pinned to a specific version, as a second line of defence against a real secret being committed. It is a CI-only dependency and never ships to users.

### 10.3 Evaluation corpus

`eval/corpus/` holds two sets:

- **risky/**: synthetic clips each of which should trip at least one rule, labelled with the expected rule IDs. It covers every category, plus evasion attempts such as commands split across lines, `-EncodedCommand` with base64, mixed-script lookalikes and payloads padded past the size limits.
- **benign/**: ordinary clips that should trip nothing: code written for this project or generated, prose written for the corpus, CSV and JSON with generated data, log lines, UUIDs, git hashes, base64 of random bytes, minified JavaScript, URLs on reserved domains, and non-Latin text such as Arabic, Hebrew, Hindi, Japanese and emoji with joiners. The last group matters because right-to-left text and emoji legitimately use some of the characters the hidden-text rules look for.

Nothing goes into the corpus from the open web. Scraped code can carry real secrets and has its own licence.

### 10.4 Metrics and the false-positive budget

Until the corpus exists, `tools/eval/secrets.ts`, `tools/eval/commands.ts` and `tools/eval/hidden-text.ts` (`pnpm eval` runs all three) run each pack over its own fixture module, with only that pack's rules, and report true positives, false positives (known and unexpected), misses, precision and recall per rule against each rule's target, and a hand-maintained list of false-positive risks and gaps the fixtures do not cover. It exits non-zero if a rule falls below its recall target or an unexpected false positive appears. `pnpm eval:write` saves the reports to `eval/reports/secrets.md`, `eval/reports/commands.md` and `eval/reports/hidden-text.md`.

Once the corpus exists, `tools/eval` runs every pack over it and writes a report (Markdown and JSON) with, per rule and per category:

- **recall**: share of risky clips where the expected rule fired;
- **false-positive rate**: findings per 1,000 benign clips, split by severity;
- **span accuracy**: whether highlights land on the expected characters;
- timing: median and 99th percentile scan time.

The report is committed with each pack version change, so reviewers can see the effect of a rule change in the diff.

#### Targets

Every rule declares a recall target in its `targets.recall` field (section 4.1). Until Stage 0 produces real numbers, the defaults by severity are:

| Rule severity | Recall target on that rule's risky clips |
| --- | --- |
| high | 0.95 |
| medium | 0.90 |
| low | 0.80 |
| info | none |

A rule may set a lower target if its pull request explains why. The report shows each rule's measured recall next to its target.

The false-positive budget across the benign corpus is at most 1 high-severity finding and at most 5 findings of any severity per 1,000 benign clips.

CI fails if:

- any risky clip that used to be caught is no longer caught, unless the change says why;
- a rule's measured recall falls below its target;
- the false-positive rate on the benign corpus goes over the budget.

> **Decision D12:** the false-positive budget and recall targets above are **targets, not claims**. They measure the rules against a corpus written by the same people who wrote the rules, so they say nothing reliable about real-world accuracy. They are revisited at the end of Stage 0 with real numbers. No figure from the evaluation report may appear on the website, in the README or in a store listing as a statement of how accurate ClipTripwire is.

Stage 1 adds an issue template for reporting false positives with a synthetic reproduction, and reported cases go into the benign corpus.

### 10.5 Other tests

- **Fuzzing:** random and adversarial strings, including very long runs, deep nesting, unpaired surrogates and every invisible code point, checked for crashes, time-budget breaches and out-of-bounds spans.
- **No-network, canary and zero-write tests:** see section 6.3.
- **Extension end-to-end:** a headless browser test that pastes synthetic fixtures into local test pages, with `<input>`, `<textarea>` and `contenteditable`, and checks that the paste is paused, the masked highlight shows, and each choice inserts the right text.

## 11. Network, permission, dependency and storage inventory

Everything ClipTripwire does or might do that crosses the device boundary, asks for a permission, adds a dependency or stores data. Anything not listed here is not allowed.

### Network

| Call | Status | Carries clip content? |
| --- | --- | --- |
| Loading the landing page and playground from GitHub Pages | Landing page live; playground approved (D3) | No |
| Chrome Web Store extension updates | Inherent to the store | No |
| Desktop update check | Not in the first release (D9) | No |
| Send-to-device transfer or relay | Stage 3, separate design and approval | Yes, end-to-end encrypted |
| Remote rule-pack updates | Not allowed (D4) | No |
| Crash reporting or usage counts | Not allowed (D13) | Must not |
| Link reputation or secret-validity lookups | **Never.** Would send clip content off the device | — |

### Permissions

Extension: `storage`, `activeTab`, `scripting`, and optional per-site host permissions (D5). Desktop: none beyond a normal user process; no administrator rights.

### Dependencies

Runtime: none in `packages/core` (D1). Dev and CI: pnpm, TypeScript, esbuild, `node:test`, a headless browser for extension tests, and a secret scanner (D2, D11). Installed so far: `typescript` only, pinned exactly, with install scripts disabled in `.npmrc`. Desktop runtime: pending D7. Every dependency is pinned in a lockfile and reviewed before it is added (threat model T4).

### Storage

| What | Where | Contains clip content? |
| --- | --- | --- |
| Extension settings | `chrome.storage.local` | No (D6) |
| Playground settings | Nothing stored. No `localStorage`, no cookies | No |
| Desktop settings | A local settings file in the user's profile | No |
| Desktop clip history | Off by default; memory only when on (D8) | Yes, excluding sensitive clips |
| Previous clip for swap detection | Memory only, 60 seconds | Yes, never on disk |
| Findings and their metadata (rule IDs, offsets, lengths, facts) | Memory only, while the warning is on screen | Treated as content (section 3.4); never logged or stored by default |
| Diagnostic view, if approved (D17) | Memory only, one session, opt-in | Rule IDs and timings for the current clip only |

## Decision register

Statuses: **Approved**, **Approved with conditions** (the conditions are binding), **Pending** (not decided; do not build) and **Implemented**. Dates are when the status last changed.

| ID | Decision | Status | Date | Conditions and notes |
| --- | --- | --- | --- | --- |
| D1 | Core in TypeScript, compiled to plain ES2022, with no runtime dependencies | Approved | 2026-12-19 | |
| D2 | Dev tooling: pnpm, TypeScript, esbuild, `node:test` | Approved | 2026-12-19 | First slice: Node 24 runs the TypeScript sources directly by stripping types, so tests need no build step. `typescript` 7.0.2 is used for type-checking only. pnpm 12.29.0 is pinned in `packageManager` and run through corepack. No `@types/node`: tests and tools use a small local declaration file, `types/node-shim.d.ts`, and `packages/core` is type-checked without Node or DOM types, so a stray `fetch` or `console` there fails the build. esbuild not added: the playground is compiled by `tsc` without bundling (section 6.3) |
| D3 | Playground built into `ClipTripWire/play/` on the existing GitHub Pages site | Approved with conditions | 2026-12-19 | Strict CSP blocking all outgoing connections; build fails if it is missing or weakened (section 6.3). Built from `apps/web/playground` and copied to `play/` on gh-pages by the Pages workflow; the CSP check is in place |
| D4 | No remote rule-pack updates; packs ship only with releases | Approved | 2026-12-19 | |
| D5 | Extension permissions: `storage`, `activeTab`, `scripting`, optional per-site host permissions; no `clipboardRead` | Approved | 2026-12-19 | Prototype check (section 7.3) must pass P1–P3 before Stage 1 extension work |
| D6 | Extension settings in `chrome.storage.local` only; never `storage.sync` | Approved | 2026-12-19 | |
| D7 | Desktop shell and runtime chosen at Stage 2 | Approved with conditions | 2026-12-19 | Written comparison finished and reviewed before Stage 2 starts |
| D8 | Desktop clip history off by default; memory only when on | Approved | 2026-12-19 | Writing history to disk needs a new decision |
| D9 | No desktop update checks in the first release | Approved with conditions | 2026-12-19 | Document how users learn about security fixes (section 8.4, SECURITY.md) |
| D10 | Windows code signing before the first public desktop release | Approved with conditions | 2026-12-19 | No spending commitment yet; any cost is a separate decision |
| D11 | Secret scanner in CI, pinned version, CI only | Approved | 2026-12-19 | |
| D12 | False-positive budget and per-rule recall targets | Approved with conditions | 2026-12-19 | Targets, not proven claims; never published as accuracy figures; recall targets per rule (section 10.4) |
| D13 | No crash reporting or telemetry | Approved | 2026-12-19 | |
| D14 | Pin GitHub Actions to full commit SHAs and minimise workflow permissions | Implemented | 2026-12-19 | Pages workflow: `actions/checkout` v7.0.1 and `actions/setup-node` v7.2.0 pinned by SHA; no workflow-level permissions; job has `contents: write` only; checkout keeps no token and only the final push step sees it. Applies to every future workflow |
| D15 | Two-factor authentication on GitHub and the Chrome Web Store; branch protection on `main` | Approved | 2026-12-19 | Account settings; the maintainer applies them |
| D16 | Reproducible builds, hashes and signed build records (GitHub artifact attestations) for releases | Approved with conditions | 2026-12-19 | Must not block ClipTripwire Lite: Lite may ship with hashes and attestations before reproducibility is verified, and says so in its release notes |
| D17 | Opt-in, memory-only diagnostic view for false-positive reports (section 3.4) | Pending | 2026-12-19 | Raised by the finding-metadata amendment. Recommended: yes, not before Stage 1 needs it |
| D18 | Read `text/html` from the paste event and detect text hidden by inline styles (section 3.5) | Approved | 2026-12-28 | Raised by the [hidden HTML spike](html-hidden-text-spike.md). No new permission. HTML is held in memory for the check only. Recommended: yes |
| D19 | User-made exceptions in `chrome.storage.local`: trusted origins, and rule IDs ignored per origin (section 7.4) | Approved | 2026-12-30 | Requested by the maintainer. Stored only on the user's explicit action, never by default or after Paste anyway. Origin and rule ID only: no clip content, finding, count, time or hash. Must be visible in the popup, removable in settings, and undoable at once |
