import { keyedValue } from "./keyed-value.js";
import { urlPassword } from "./url-password.js";
import { pemPrivateKey } from "./pem-private-key.js";
import { jwt } from "./jwt.js";
import { shellPipeline } from "./shell-pipeline.js";
import { powershellDownload } from "./powershell-download.js";
import { encodedCommand } from "./encoded-command.js";
import { runBoxLure } from "./run-box-lure.js";
import { recursiveDelete } from "./recursive-delete.js";
import { bidiControls, invisibleChars, tagText } from "./hidden-text.js";
export const BUILTINS = new Map([
    keyedValue, urlPassword, pemPrivateKey, jwt,
    shellPipeline, powershellDownload, encodedCommand, runBoxLure, recursiveDelete,
    tagText, invisibleChars, bidiControls,
].map((b) => [b.name, b]));
