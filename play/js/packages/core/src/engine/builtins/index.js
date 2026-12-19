import { keyedValue } from "./keyed-value.js";
import { urlPassword } from "./url-password.js";
import { pemPrivateKey } from "./pem-private-key.js";
import { jwt } from "./jwt.js";
export const BUILTINS = new Map([keyedValue, urlPassword, pemPrivateKey, jwt].map((b) => [b.name, b]));
