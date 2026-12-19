// Risks the synthetic fixtures do not measure. Reviewed by hand whenever a
// secrets rule changes. When a risk gets a fixture, move it into
// packages/core/fixtures/secrets.fixtures.ts and delete it here.

export const UNCOVERED_RISKS = {
  falsePositives: {
    "secret.generic-assignment": [
      "Session IDs, nonces, request IDs and idempotency keys stored under names ending in 'token' or 'key'.",
      "Random identifiers such as upload tokens or share-link tokens that grant little or nothing on their own.",
      "Hashes or encrypted blobs assigned to 'secret' fields in exported config, where the value is not usable as a credential.",
      "Long random test values in other people's code, pasted when asking for help.",
    ],
    "secret.password-assignment": [
      "Default or demo credentials in setup guides, such as 'password: admin123'. These are real passwords, but sharing them is usually harmless.",
      "Example passwords in tutorials that are not in the placeholder list.",
      "Configuration keys that end in 'password' but hold something else, such as a policy name.",
    ],
    "secret.url-password": [
      "Sample connection strings in documentation with realistic-looking passwords.",
      "Package registry URLs of the form user:token@host, which are real credentials but are pasted routinely in CI logs.",
    ],
    "secret.jwt": [
      "Expired tokens in logs and bug reports. Expiry cannot be checked without the clock in the token, which is not read.",
      "ID tokens with no access rights of their own.",
    ],
    "secret.aws-access-key-id": [
      "Key IDs in CloudTrail logs and IAM listings, where the ID appears without its secret. Reported at medium severity for this reason.",
    ],
    "secret.private-key": [
      "Test keys published in open-source projects and local development certificates, which are not secret.",
      "Encrypted OpenSSH keys, reported as unencrypted at high severity because OpenSSH does not mark encryption outside the base64 body.",
    ],
    "provider tokens (GitHub, GitLab, Slack, Stripe, Google, OpenAI, Anthropic, npm, SendGrid)": [
      "Revoked or expired tokens. ClipTripwire never checks whether a token works, because that would send it off the device.",
      "Prefixes that a provider changes or that another service starts to reuse.",
    ],
  },
  falseNegatives: {
    "secret.password-assignment": [
      "Passphrases with spaces, which are skipped to avoid flagging sentences.",
      "Passwords shorter than 6 characters.",
      "Keys other than password, passwd and pwd, such as 'pass' or 'pw'.",
      "Unquoted passwords in the middle of a line that are short or not random-looking.",
    ],
    "secret.generic-assignment": [
      "Secrets under names not in the key list, or with no name at all.",
      "Secrets shorter than 16 characters or below 3.5 bits per character.",
    ],
    "all rules": [
      "Secrets split across lines, wrapped, or encoded (for example base64 of a config file).",
      "Credentials for services with no specific rule and no recognisable key name.",
      "Anything past the 256 KiB full-scan limit (reported as a partial scan, not as clean).",
    ],
  },
} as const;
