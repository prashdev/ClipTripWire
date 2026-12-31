// How serious a finding must be to pause a paste. Plain data, no browser APIs;
// settings.ts names where it is stored.
//
// A mode decides only between pausing and the grey dot. It never changes which
// rules run, and a paste that could not be fully checked is paused in every
// mode (content.ts). An info finding is not shown in any of them.

import type { Severity } from "../../../packages/core/src/index.ts";

export type Mode = "strict" | "balanced" | "quiet";

export const DEFAULT_MODE: Mode = "balanced";

const PAUSES: Record<Mode, readonly Severity[]> = {
  strict: ["low", "medium", "high"],
  balanced: ["medium", "high"],
  quiet: ["high"],
};

/** The stored mode. Missing, as in every version before modes, or not one of the three: balanced, which is how those versions behaved. */
export function readMode(value: unknown): Mode {
  return value === "strict" || value === "balanced" || value === "quiet" ? value : DEFAULT_MODE;
}

export function pausesIn(mode: Mode, severity: Severity): boolean {
  return PAUSES[mode].includes(severity);
}
