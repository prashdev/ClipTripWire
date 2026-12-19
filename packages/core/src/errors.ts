// Errors carry a fixed code and nothing else: no rule ID, offset, length or
// clip text (architecture section 3.4).

export type ErrorCode = "E_PACK_INVALID" | "E_REMEDY_UNSUPPORTED" | "E_INPUT";

export class CoreError extends Error {
  readonly code: ErrorCode;

  constructor(code: ErrorCode) {
    super(code);
    this.name = "CoreError";
    this.code = code;
  }
}
