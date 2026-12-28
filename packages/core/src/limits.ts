// Initial targets from architecture section 9. Not yet measured.

export const DEFAULT_LIMITS = {
  budgetMs: 50,
  maxChars: 262_144,
  hardLimitChars: 2_097_152,
  /** For text/html, which is mostly styles and embedded pictures. */
  htmlHardLimitChars: 16_777_216,
} as const;
