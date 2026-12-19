import type { Fact } from "../../types.ts";

export type ParamSpec = { required?: boolean } & (
  | { type: "string-list"; minItems: number; maxItems: number; itemPattern: RegExp }
  | { type: "enum"; values: readonly string[] }
  | { type: "integer"; min: number; max: number }
  | { type: "number"; min: number; max: number }
  | { type: "boolean" }
);

export interface RawMatch {
  start: number;
  end: number;
  facts?: Fact[];
}

/**
 * A detector implemented in code. Every built-in must run in time linear in
 * the length of the text, with per-position work bounded by its parameters.
 */
export interface Builtin {
  readonly name: string;
  readonly params: Readonly<Record<string, ParamSpec>>;
  find(text: string, params: Readonly<Record<string, unknown>>): RawMatch[];
}
