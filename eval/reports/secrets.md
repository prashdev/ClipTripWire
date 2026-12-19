# Secrets pack evaluation (pack 0.1.0)

> These figures come from synthetic fixtures written by the same people who wrote the rules.
> They check the rules against their targets. They are **not** a measure of real-world accuracy
> and must not be quoted as one (decision D12).

Fixtures: 57 (27 positive, 25 near-miss negative, 5 known false positive).

## Overall

| Measure | Value |
| --- | --- |
| True positives | 30 |
| False positives, known and accepted | 5 |
| False positives, unexpected | 0 |
| Missed | 0 |
| Precision, counting known false positives | 85.7% |
| Precision, unexpected false positives only | 100.0% |
| Recall | 100.0% |
| Scan time per fixture, median / 99th percentile | 0 ms / 1 ms |

## Per rule

| Rule | TP | FP (known) | FP (unexpected) | Missed | Precision | Recall | Recall target | Result |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `secret.private-key` | 2 | 0 | 0 | 0 | 100.0% | 100.0% | 95% | meets target |
| `secret.encrypted-private-key` | 2 | 0 | 0 | 0 | 100.0% | 100.0% | 90% | meets target |
| `secret.aws-access-key-id` | 2 | 1 | 0 | 0 | 66.7% | 100.0% | 90% | meets target |
| `secret.aws-secret-access-key` | 2 | 0 | 0 | 0 | 100.0% | 100.0% | 95% | meets target |
| `secret.github-token` | 1 | 0 | 0 | 0 | 100.0% | 100.0% | 95% | meets target |
| `secret.github-fine-grained-token` | 1 | 0 | 0 | 0 | 100.0% | 100.0% | 95% | meets target |
| `secret.gitlab-token` | 1 | 0 | 0 | 0 | 100.0% | 100.0% | 95% | meets target |
| `secret.slack-token` | 1 | 0 | 0 | 0 | 100.0% | 100.0% | 95% | meets target |
| `secret.stripe-live-key` | 1 | 0 | 0 | 0 | 100.0% | 100.0% | 95% | meets target |
| `secret.stripe-test-key` | 1 | 0 | 0 | 0 | 100.0% | 100.0% | 80% | meets target |
| `secret.google-api-key` | 1 | 0 | 0 | 0 | 100.0% | 100.0% | 95% | meets target |
| `secret.openai-api-key` | 1 | 0 | 0 | 0 | 100.0% | 100.0% | 95% | meets target |
| `secret.anthropic-api-key` | 1 | 0 | 0 | 0 | 100.0% | 100.0% | 95% | meets target |
| `secret.npm-token` | 1 | 0 | 0 | 0 | 100.0% | 100.0% | 95% | meets target |
| `secret.sendgrid-api-key` | 1 | 0 | 0 | 0 | 100.0% | 100.0% | 95% | meets target |
| `secret.jwt` | 1 | 1 | 0 | 0 | 50.0% | 100.0% | 90% | meets target |
| `secret.url-password` | 2 | 0 | 0 | 0 | 100.0% | 100.0% | 95% | meets target |
| `secret.password-assignment` | 4 | 1 | 0 | 0 | 80.0% | 100.0% | 95% | meets target |
| `secret.generic-assignment` | 4 | 2 | 0 | 0 | 66.7% | 100.0% | 90% | meets target |

## False positives found in the fixtures

- **csrf-token** flagged by `secret.generic-assignment` (known, accepted): A CSRF token in JSON.
  A long random value under a name ending in 'token'. CSRF tokens are short-lived and tied to one session, so sharing one is low risk, but the rule cannot tell them apart from API tokens.
- **pagination-token** flagged by `secret.generic-assignment` (known, accepted): A pagination cursor in an API response.
  Page cursors are random-looking and named 'token', but grant no access. Common in API responses people paste into issues.
- **aws-docs-example** flagged by `secret.aws-access-key-id` (known, accepted): AWS's own example key ID quoted in documentation.
  Vendor example values have the real format. Flagging them is deliberate: the rule cannot know which values are published examples without a list, and a list would miss others.
- **test-password-literal** flagged by `secret.password-assignment` (known, accepted): A password literal in a unit test.
  Test passwords look exactly like real ones. Code with literal passwords is worth a second look even in tests.
- **docs-example-jwt** flagged by `secret.jwt` (known, accepted): A sample JWT from documentation.
  Published sample tokens are structurally real JWTs. Whether one is expired or a demo cannot be told from the text.

## Missed

None.

## False-positive risks the fixtures do not cover

Cases likely to be flagged wrongly in real use, which no fixture measures yet:

- `secret.generic-assignment`: Session IDs, nonces, request IDs and idempotency keys stored under names ending in 'token' or 'key'.
- `secret.generic-assignment`: Random identifiers such as upload tokens or share-link tokens that grant little or nothing on their own.
- `secret.generic-assignment`: Hashes or encrypted blobs assigned to 'secret' fields in exported config, where the value is not usable as a credential.
- `secret.generic-assignment`: Long random test values in other people's code, pasted when asking for help.
- `secret.password-assignment`: Default or demo credentials in setup guides, such as 'password: admin123'. These are real passwords, but sharing them is usually harmless.
- `secret.password-assignment`: Example passwords in tutorials that are not in the placeholder list.
- `secret.password-assignment`: Configuration keys that end in 'password' but hold something else, such as a policy name.
- `secret.url-password`: Sample connection strings in documentation with realistic-looking passwords.
- `secret.url-password`: Package registry URLs of the form user:token@host, which are real credentials but are pasted routinely in CI logs.
- `secret.jwt`: Expired tokens in logs and bug reports. Expiry cannot be checked without the clock in the token, which is not read.
- `secret.jwt`: ID tokens with no access rights of their own.
- `secret.aws-access-key-id`: Key IDs in CloudTrail logs and IAM listings, where the ID appears without its secret. Reported at medium severity for this reason.
- `secret.private-key`: Test keys published in open-source projects and local development certificates, which are not secret.
- `secret.private-key`: Encrypted OpenSSH keys, reported as unencrypted at high severity because OpenSSH does not mark encryption outside the base64 body.
- `provider tokens (GitHub, GitLab, Slack, Stripe, Google, OpenAI, Anthropic, npm, SendGrid)`: Revoked or expired tokens. ClipTripwire never checks whether a token works, because that would send it off the device.
- `provider tokens (GitHub, GitLab, Slack, Stripe, Google, OpenAI, Anthropic, npm, SendGrid)`: Prefixes that a provider changes or that another service starts to reuse.

## Known gaps (likely misses)

- `secret.password-assignment`: Passphrases with spaces, which are skipped to avoid flagging sentences.
- `secret.password-assignment`: Passwords shorter than 6 characters.
- `secret.password-assignment`: Keys other than password, passwd and pwd, such as 'pass' or 'pw'.
- `secret.password-assignment`: Unquoted passwords in the middle of a line that are short or not random-looking.
- `secret.generic-assignment`: Secrets under names not in the key list, or with no name at all.
- `secret.generic-assignment`: Secrets shorter than 16 characters or below 3.5 bits per character.
- `all rules`: Secrets split across lines, wrapped, or encoded (for example base64 of a config file).
- `all rules`: Credentials for services with no specific rule and no recognisable key name.
- `all rules`: Anything past the 256 KiB full-scan limit (reported as a partial scan, not as clean).

**Result: pass.**
