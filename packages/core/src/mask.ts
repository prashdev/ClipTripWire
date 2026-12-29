// maskSpan(): what is shown in place of a secret.

/**
 * The rule's short name and the length, e.g. `[aws-secret-access-key, 40 characters]`.
 * No character of the secret is shown, so a masked highlight is safe on a
 * shared screen. The length counts characters, not UTF-16 units.
 */
export function maskSpan(value: string, ruleId: string): string {
  return `[${ruleId.slice(ruleId.indexOf(".") + 1)}, ${characters(value)}]`;
}

export function characters(value: string): string {
  const count = Array.from(value).length;
  return `${count.toLocaleString("en-GB")} ${count === 1 ? "character" : "characters"}`;
}
