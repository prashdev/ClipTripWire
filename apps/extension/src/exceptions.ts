// What the user chose not to be warned about: sites they trust, and rules they
// ignore on a site. Plain data, no browser APIs; settings.ts stores it.
//
// An exception holds an origin and a rule ID, never anything about a paste. It
// is for one exact origin: scheme, host and port. https://example.com says
// nothing about http://example.com, https://www.example.com or another port.

export interface Exceptions {
  readonly trusted: readonly string[];
  readonly ignored: Readonly<Record<string, readonly string[]>>;
}

export const NO_EXCEPTIONS: Exceptions = { trusted: [], ignored: {} };

/** `value` if it is an exact http or https origin, else null. A sandboxed frame has none, so it can have no exceptions. */
export function siteOrigin(value: unknown): string | null {
  return typeof value === "string" && /^https?:\/\/[^\s/?#@\\*]{1,260}$/.test(value) ? value : null;
}

const strings = (list: unknown) => (Array.isArray(list) ? [...new Set(list.filter((x): x is string => typeof x === "string"))] : []);

/** Reads the stored setting. Anything malformed is dropped, which leaves the check on. */
export function readExceptions(value: unknown): Exceptions {
  if (typeof value !== "object" || value === null) return NO_EXCEPTIONS;
  const { trusted, ignored } = value as { trusted?: unknown; ignored?: unknown };
  const rules: Record<string, string[]> = {};
  if (typeof ignored === "object" && ignored !== null) {
    for (const [origin, ids] of Object.entries(ignored)) {
      const kept = strings(ids).filter((id) => /^[a-z0-9-]+\.[a-z0-9-]+$/.test(id));
      if (siteOrigin(origin) && kept.length > 0) rules[origin] = kept;
    }
  }
  return { trusted: strings(trusted).filter((o) => siteOrigin(o) !== null), ignored: rules };
}

export function withTrust(e: Exceptions, origin: string, on: boolean): Exceptions {
  const others = e.trusted.filter((o) => o !== origin);
  return { ...e, trusted: on ? [...others, origin] : others };
}

export function withIgnored(e: Exceptions, origin: string, ruleId: string, on: boolean): Exceptions {
  const { [origin]: now = [], ...rest } = e.ignored;
  const others = now.filter((id) => id !== ruleId);
  const next = on ? [...others, ruleId] : others;
  return { ...e, ignored: next.length > 0 ? { ...rest, [origin]: next } : rest };
}

/** Without any exception on a site that was turned off, so that turning it on again starts afresh. `pattern` is like https://example.com/*, for every port. */
export function withoutSite(e: Exceptions, pattern: string): Exceptions {
  const site = pattern.replace(/\/\*$/, "");
  const gone = (origin: string) => origin === site || origin.startsWith(`${site}:`);
  return { trusted: e.trusted.filter((o) => !gone(o)), ignored: Object.fromEntries(Object.entries(e.ignored).filter(([o]) => !gone(o))) };
}
