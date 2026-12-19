// The complete list of built-in detectors a rule pack may name. Adding one is
// a code change with its own review (architecture section 4.2).

import type { Builtin } from "./types.ts";
import { keyedValue } from "./keyed-value.ts";
import { urlPassword } from "./url-password.ts";
import { pemPrivateKey } from "./pem-private-key.ts";
import { jwt } from "./jwt.ts";

export const BUILTINS: ReadonlyMap<string, Builtin> = new Map(
  [keyedValue, urlPassword, pemPrivateKey, jwt].map((b) => [b.name, b]),
);

export type { Builtin, ParamSpec, RawMatch } from "./types.ts";
