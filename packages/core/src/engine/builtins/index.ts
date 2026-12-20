// The complete list of built-in detectors a rule pack may name. Adding one is
// a code change with its own review (architecture section 4.2).

import type { Builtin } from "./types.ts";
import { keyedValue } from "./keyed-value.ts";
import { urlPassword } from "./url-password.ts";
import { pemPrivateKey } from "./pem-private-key.ts";
import { jwt } from "./jwt.ts";
import { shellPipeline } from "./shell-pipeline.ts";
import { powershellDownload } from "./powershell-download.ts";
import { encodedCommand } from "./encoded-command.ts";
import { runBoxLure } from "./run-box-lure.ts";
import { recursiveDelete } from "./recursive-delete.ts";
import { bidiControls, invisibleChars, tagText } from "./hidden-text.ts";

export const BUILTINS: ReadonlyMap<string, Builtin> = new Map(
  [
    keyedValue, urlPassword, pemPrivateKey, jwt,
    shellPipeline, powershellDownload, encodedCommand, runBoxLure, recursiveDelete,
    tagText, invisibleChars, bidiControls,
  ].map(
    (b) => [b.name, b],
  ),
);

export type { Builtin, ParamSpec, RawMatch } from "./types.ts";
