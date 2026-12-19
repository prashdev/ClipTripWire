// SYNTHETIC: every value in this file is made up.
//
// - Tokens are assembled at run time from split prefixes and seeded random
//   characters (see synth.ts), so no complete secret appears in the source.
// - The only literal keys are AWS's own documentation examples
//   (AKIAIOSFODNN7EXAMPLE and its matching ...EXAMPLEKEY secret).
// - Hosts are reserved names: example.com, example.net, localhost.
// - People's names are placeholders such as Jo Bloggs.
//
// Kinds:
//   positive             must be flagged, with exactly the listed findings
//   negative             must not be flagged at all (near misses)
//   known-false-positive is flagged on purpose and counted as a false
//                        positive in the evaluation; kept so the risk is
//                        visible rather than hidden

import { ALNUM, BASE64, BASE64URL, DIGITS, HEX, UPPER, base64url, p, pem, synth } from "./synth.ts";

export interface ExpectedFinding {
  ruleId: string;
  /** The exact text the finding must highlight. */
  secret: string;
}

export interface SecretFixture {
  id: string;
  kind: "positive" | "negative" | "known-false-positive";
  description: string;
  text: string;
  expect: ExpectedFinding[];
  /** For negatives: rules this case is a near miss for. */
  nearMissFor?: string[];
  /** For known false positives: why it is flagged and why that is accepted. */
  why?: string;
}

// --- Synthetic values ------------------------------------------------------

const AWS_DOC_KEY_ID = "AKIAIOSFODNN7EXAMPLE";
const AWS_DOC_SECRET = "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY";

const stsKeyId = p("AS", "IA", synth(UPPER + DIGITS, 16, 101));
const stsSecret = synth(BASE64, 40, 102);
const stsSession = synth(BASE64, 120, 103);

const ghClassic = p("gh", "p_", synth(ALNUM, 36, 111));
const ghFine = p("github", "_pat_", synth(ALNUM, 22, 112), "_", synth(ALNUM, 59, 113));
const glToken = p("gl", "pat-", synth(ALNUM + "-_", 20, 114));
const slackBot = p("xo", "xb-", synth(DIGITS, 12, 115), "-", synth(DIGITS, 13, 116), "-", synth(ALNUM, 24, 117));
const stripeLive = p("sk", "_live_", synth(ALNUM, 34, 118));
const stripeTest = p("sk", "_test_", synth(ALNUM, 34, 119));
const googleKey = p("AI", "za", synth(BASE64URL, 35, 120));
const openaiKey = p("sk-", "proj-", synth(BASE64URL, 120, 121));
const anthropicKey = p("sk-", "ant-", "api03-", synth(BASE64URL, 93, 122), "AA");
const npmToken = p("np", "m_", synth(ALNUM, 36, 123));
const sendgridKey = p("S", "G.", synth(BASE64URL, 22, 124), ".", synth(BASE64URL, 43, 125));

const jwtHeader = base64url('{"alg":"HS256","typ":"JWT"}');
const jwt = p(
  jwtHeader,
  ".",
  base64url('{"sub":"synthetic-user-1","name":"Jo Bloggs","iat":1700000000}'),
  ".",
  synth(BASE64URL, 43, 126),
);
const docsJwt = p(
  jwtHeader,
  ".",
  base64url('{"sub":"1234567890","name":"Example Person","iat":1516239022}'),
  ".",
  synth(BASE64URL, 43, 127),
);

const rsaKey = pem(p("RSA PRIV", "ATE KEY"), 130);
const opensshKey = pem(p("OPENSSH PRIV", "ATE KEY"), 140);
const encryptedKey = pem(p("ENCRYPTED PRIV", "ATE KEY"), 150);
const legacyEncryptedKey = pem(
  p("RSA PRIV", "ATE KEY"),
  160,
  8,
  p("Proc-Type: 4,ENCRYPTED\nDEK-Info: AES-128-CBC,", synth("0123456789ABCDEF", 32, 161), "\n\n"),
);
const publicKey = pem("PUBLIC KEY", 170, 6);
const certificate = pem("CERTIFICATE", 180, 12);

const pgPassword = synth(ALNUM, 18, 190);
const mongoPassword = synth(ALNUM, 22, 191);
const dockerPassword = synth(ALNUM, 20, 192);
const clientSecret = synth(ALNUM, 40, 193);
const hexApiKey = synth(HEX, 32, 194);
const azureAccountKey = p(synth(BASE64, 86, 195), "==");

// --- Positives -------------------------------------------------------------

const positives: SecretFixture[] = [
  {
    id: "aws-terminal-pair",
    kind: "positive",
    description: "AWS key pair pasted with a terminal error (the website's example)",
    text: [
      "$ aws s3 ls s3://reports-archive",
      "An error occurred (AccessDenied)",
      `$ export AWS_ACCESS_KEY_ID=${AWS_DOC_KEY_ID}`,
      `$ export AWS_SECRET_ACCESS_KEY=${AWS_DOC_SECRET}`,
    ].join("\n"),
    expect: [
      { ruleId: "secret.aws-access-key-id", secret: AWS_DOC_KEY_ID },
      { ruleId: "secret.aws-secret-access-key", secret: AWS_DOC_SECRET },
    ],
  },
  {
    id: "aws-sts-json",
    kind: "positive",
    description: "Temporary AWS credentials in JSON output",
    text: `{"Credentials": {"AccessKeyId": "${stsKeyId}", "SecretAccessKey": "${stsSecret}", "SessionToken": "${stsSession}"}}`,
    expect: [
      { ruleId: "secret.aws-access-key-id", secret: stsKeyId },
      { ruleId: "secret.aws-secret-access-key", secret: stsSecret },
      { ruleId: "secret.generic-assignment", secret: stsSession },
    ],
  },
  {
    id: "github-token-in-remote",
    kind: "positive",
    description: "GitHub token inside a git remote URL",
    text: `git remote set-url origin https://x-access-token:${ghClassic}@git.example.com/acme/app.git`,
    expect: [{ ruleId: "secret.github-token", secret: ghClassic }],
  },
  {
    id: "github-fine-grained-env",
    kind: "positive",
    description: "Fine-grained GitHub token in an environment variable",
    text: `GH_TOKEN=${ghFine}`,
    expect: [{ ruleId: "secret.github-fine-grained-token", secret: ghFine }],
  },
  {
    id: "gitlab-token-ci",
    kind: "positive",
    description: "GitLab token in CI variables",
    text: `variables:\n  GITLAB_TOKEN: ${glToken}\n  STAGE: deploy`,
    expect: [{ ruleId: "secret.gitlab-token", secret: glToken }],
  },
  {
    id: "slack-token-curl",
    kind: "positive",
    description: "Slack bot token in a curl command",
    text: `curl -H "Authorization: Bearer ${slackBot}" https://hooks.example.com/api/chat.postMessage`,
    expect: [{ ruleId: "secret.slack-token", secret: slackBot }],
  },
  {
    id: "stripe-live-env",
    kind: "positive",
    description: "Live Stripe secret key in a .env file",
    text: `STRIPE_SECRET_KEY=${stripeLive}\nSTRIPE_CURRENCY=gbp`,
    expect: [{ ruleId: "secret.stripe-live-key", secret: stripeLive }],
  },
  {
    id: "stripe-test-python",
    kind: "positive",
    description: "Stripe test-mode key in Python",
    text: `stripe.api_key = "${stripeTest}"`,
    expect: [{ ruleId: "secret.stripe-test-key", secret: stripeTest }],
  },
  {
    id: "google-key-js",
    kind: "positive",
    description: "Google API key in a JavaScript config object",
    text: `const config = { apiKey: "${googleKey}", authDomain: "demo.example.com" };`,
    expect: [{ ruleId: "secret.google-api-key", secret: googleKey }],
  },
  {
    id: "openai-key-python",
    kind: "positive",
    description: "OpenAI project key passed in code",
    text: `client = OpenAI(api_key="${openaiKey}")`,
    expect: [{ ruleId: "secret.openai-api-key", secret: openaiKey }],
  },
  {
    id: "anthropic-key-env",
    kind: "positive",
    description: "Anthropic API key in an environment variable",
    text: `ANTHROPIC_API_KEY=${anthropicKey}`,
    expect: [{ ruleId: "secret.anthropic-api-key", secret: anthropicKey }],
  },
  {
    id: "npm-token-npmrc",
    kind: "positive",
    description: "npm token in an .npmrc line",
    text: `//registry.example.com/:_authToken=${npmToken}`,
    expect: [{ ruleId: "secret.npm-token", secret: npmToken }],
  },
  {
    id: "sendgrid-key-shell",
    kind: "positive",
    description: "SendGrid API key in a shell variable",
    text: `SENDGRID_API_KEY='${sendgridKey}'`,
    expect: [{ ruleId: "secret.sendgrid-api-key", secret: sendgridKey }],
  },
  {
    id: "jwt-bearer-header",
    kind: "positive",
    description: "JWT copied from a request header",
    text: `GET /api/me HTTP/1.1\nAuthorization: Bearer ${jwt}\nAccept: application/json`,
    expect: [{ ruleId: "secret.jwt", secret: jwt }],
  },
  {
    id: "rsa-private-key",
    kind: "positive",
    description: "RSA private key pasted into a chat message",
    text: `here's the deploy key, can you add it?\n${rsaKey}\nthanks`,
    expect: [{ ruleId: "secret.private-key", secret: rsaKey }],
  },
  {
    id: "openssh-private-key",
    kind: "positive",
    description: "OpenSSH private key on its own",
    text: opensshKey,
    expect: [{ ruleId: "secret.private-key", secret: opensshKey }],
  },
  {
    id: "encrypted-private-key",
    kind: "positive",
    description: "PKCS#8 encrypted private key",
    text: encryptedKey,
    expect: [{ ruleId: "secret.encrypted-private-key", secret: encryptedKey }],
  },
  {
    id: "legacy-encrypted-private-key",
    kind: "positive",
    description: "Older RSA key encrypted with a Proc-Type header",
    text: legacyEncryptedKey,
    expect: [{ ruleId: "secret.encrypted-private-key", secret: legacyEncryptedKey }],
  },
  {
    id: "postgres-url-password",
    kind: "positive",
    description: "Password inside a PostgreSQL connection URL",
    text: `DATABASE_URL=postgres://app_user:${pgPassword}@db.example.com:5432/app`,
    expect: [{ ruleId: "secret.url-password", secret: pgPassword }],
  },
  {
    id: "mongodb-srv-password",
    kind: "positive",
    description: "Password inside a MongoDB SRV URL",
    text: `mongodb+srv://reporting:${mongoPassword}@cluster0.example.net/?retryWrites=true`,
    expect: [{ ruleId: "secret.url-password", secret: mongoPassword }],
  },
  {
    id: "ado-connection-string",
    kind: "positive",
    description: "Password in an ADO.NET connection string",
    text: "Server=db.example.com;Database=Orders;User Id=sa;Password=Pa55w0rd!2024;",
    expect: [{ ruleId: "secret.password-assignment", secret: "Pa55w0rd!2024" }],
  },
  {
    id: "dotenv-password",
    kind: "positive",
    description: "Password in a .env file",
    text: "DB_HOST=db.example.com\nDB_PASSWORD=correct-horse-battery-staple\nDB_PORT=5432",
    expect: [{ ruleId: "secret.password-assignment", secret: "correct-horse-battery-staple" }],
  },
  {
    id: "yaml-password",
    kind: "positive",
    description: "Quoted password in YAML config",
    text: 'database:\n  host: db.example.com\n  password: "s3cr3t-Value-91"',
    expect: [{ ruleId: "secret.password-assignment", secret: "s3cr3t-Value-91" }],
  },
  {
    id: "docker-run-password",
    kind: "positive",
    description: "Password passed on a docker command line",
    text: `docker run -e POSTGRES_PASSWORD=${dockerPassword} -p 5432:5432 postgres:16`,
    expect: [{ ruleId: "secret.password-assignment", secret: dockerPassword }],
  },
  {
    id: "json-client-secret",
    kind: "positive",
    description: "OAuth client secret in JSON",
    text: `{"client_id": "demo-app", "client_secret": "${clientSecret}"}`,
    expect: [{ ruleId: "secret.generic-assignment", secret: clientSecret }],
  },
  {
    id: "python-hex-api-key",
    kind: "positive",
    description: "Hex API key assigned in Python",
    text: `api_key = '${hexApiKey}'\nresp = requests.get(URL, headers={"X-Key": api_key})`,
    expect: [{ ruleId: "secret.generic-assignment", secret: hexApiKey }],
  },
  {
    id: "azure-storage-connection",
    kind: "positive",
    description: "Azure-style storage connection string",
    text: `DefaultEndpointsProtocol=https;AccountName=demo;AccountKey=${azureAccountKey};EndpointSuffix=core.example.net`,
    expect: [{ ruleId: "secret.generic-assignment", secret: azureAccountKey }],
  },
];

// --- Negatives (near misses) -----------------------------------------------

const negatives: SecretFixture[] = [
  {
    id: "git-log",
    kind: "negative",
    description: "Commit hash and author line",
    text: "commit 3f786850e387550fdab836ed7e6dc881de23001b\nAuthor: Jo Bloggs <jo@example.com>\nDate:   Tue Nov 14 10:00:00 2023 +0000",
    expect: [],
    nearMissFor: ["secret.generic-assignment"],
  },
  {
    id: "uuids",
    kind: "negative",
    description: "A list of UUIDs",
    text: "3b241101-e2bb-4255-8caf-4136c566a962\n0f8fad5b-d9cb-469f-a165-70867728950e\n7c9e6679-7425-40de-944b-e07fc1f90ae7",
    expect: [],
    nearMissFor: ["secret.generic-assignment"],
  },
  {
    id: "lockfile-integrity",
    kind: "negative",
    description: "Integrity hashes from a lockfile",
    text: `  resolution: {integrity: sha512-${synth(BASE64, 86, 201)}==}\n  "integrity": "sha512-${synth(BASE64, 86, 202)}=="`,
    expect: [],
    nearMissFor: ["secret.generic-assignment"],
  },
  {
    id: "token-placeholders",
    kind: "negative",
    description: "Documentation placeholders for tokens",
    text: [
      `export GITHUB_TOKEN=${p("gh", "p_")}${"x".repeat(36)}`,
      `GH_TOKEN=${p("github", "_pat_")}<your-token-here>`,
      `AWS_ACCESS_KEY_ID=${p("AK", "IA", "X".repeat(16))}`,
      "AWS_SECRET_ACCESS_KEY=<your-secret-access-key>",
    ].join("\n"),
    expect: [],
    nearMissFor: [
      "secret.github-token",
      "secret.github-fine-grained-token",
      "secret.aws-access-key-id",
      "secret.aws-secret-access-key",
      "secret.generic-assignment",
    ],
  },
  {
    id: "environment-references",
    kind: "negative",
    description: "Values that refer to variables instead of containing secrets",
    text: [
      "password: ${DB_PASSWORD}",
      'token = os.environ["API_TOKEN"]',
      'api_key: "{{ vault_api_key }}"',
      "secret: %APP_SECRET%",
    ].join("\n"),
    expect: [],
    nearMissFor: ["secret.password-assignment", "secret.generic-assignment"],
  },
  {
    id: "typescript-interface",
    kind: "negative",
    description: "Type annotations that name password fields",
    text: "interface Login {\n  username: string;\n  password: string;\n  token?: string;\n}",
    expect: [],
    nearMissFor: ["secret.password-assignment"],
  },
  {
    id: "python-form-read",
    kind: "negative",
    description: "Code that reads a password from a request",
    text: 'password = request.form["password"]\nif check(password):\n    login()',
    expect: [],
    nearMissFor: ["secret.password-assignment"],
  },
  {
    id: "json-schema",
    kind: "negative",
    description: "JSON Schema describing a password field",
    text: '{"password": {"type": "string", "minLength": 12}}',
    expect: [],
    nearMissFor: ["secret.password-assignment"],
  },
  {
    id: "prose",
    kind: "negative",
    description: "Ordinary sentences about passwords and keys",
    text: "Reset your password from the account page. Your API key is shown once when you create it, and the secret is never emailed.",
    expect: [],
    nearMissFor: ["secret.password-assignment", "secret.generic-assignment"],
  },
  {
    id: "url-placeholders",
    kind: "negative",
    description: "Connection URLs with placeholder or variable passwords",
    text: "postgres://user:password@localhost:5432/app\nredis://:${REDIS_PASSWORD}@cache.example.com:6379\nmysql://root:****@db.example.com/app",
    expect: [],
    nearMissFor: ["secret.url-password"],
  },
  {
    id: "urls-without-passwords",
    kind: "negative",
    description: "URLs with a user name but no password, and a short query token",
    text: "postgres://app@db.example.com/app\nhttps://docs.example.com/guide?token=abc&lang=en",
    expect: [],
    nearMissFor: ["secret.url-password", "secret.generic-assignment"],
  },
  {
    id: "data-uri",
    kind: "negative",
    description: "A base64 image in a data URI",
    text: `<img src="data:image/png;base64,${synth(BASE64, 300, 203)}" alt="">`,
    expect: [],
    nearMissFor: ["secret.generic-assignment", "secret.jwt"],
  },
  {
    id: "minified-js",
    kind: "negative",
    description: "Minified code that mentions token and secret",
    text: "function f(a,b){a.token=b;return a.secret===b&&a.password!==b}",
    expect: [],
    nearMissFor: ["secret.generic-assignment", "secret.password-assignment"],
  },
  {
    id: "public-key-and-certificate",
    kind: "negative",
    description: "A public key and a certificate, which are not secret",
    text: `${publicKey}\n${certificate}`,
    expect: [],
    nearMissFor: ["secret.private-key", "secret.encrypted-private-key"],
  },
  {
    id: "stripe-publishable",
    kind: "negative",
    description: "Stripe publishable keys, which are meant to be public",
    text: `STRIPE_PUBLISHABLE_KEY=${p("pk", "_live_", synth(ALNUM, 34, 204))}\nTEST_PK=${p("pk", "_test_", synth(ALNUM, 34, 205))}`,
    expect: [],
    nearMissFor: ["secret.stripe-live-key", "secret.stripe-test-key"],
  },
  {
    id: "prefixes-in-prose",
    kind: "negative",
    description: "Token prefixes mentioned in documentation text",
    text: [
      `Bot tokens start with ${p("xo", "xb-")} and user tokens with ${p("xo", "xp-")}.`,
      `Project keys begin with ${p("sk-", "proj-")} and Anthropic keys with ${p("sk-", "ant-")}.`,
      `A truncated Google key looks like ${p("AI", "zaSyD")}...`,
      `SendGrid keys look like ${p("S", "G.")}<id>.<secret>, and GitLab ones like ${p("gl", "pat-")}123.`,
      `${p("np", "m_")}config_cache=/tmp/npm-cache`,
      "pip install scikit-learn, which is imported as sklearn, not sk-learn.",
    ].join("\n"),
    expect: [],
    nearMissFor: [
      "secret.slack-token",
      "secret.openai-api-key",
      "secret.anthropic-api-key",
      "secret.google-api-key",
      "secret.sendgrid-api-key",
      "secret.gitlab-token",
      "secret.npm-token",
    ],
  },
  {
    id: "aws-arn",
    kind: "negative",
    description: "An AWS ARN with an account number",
    text: "arn:aws:iam::123456789012:user/demo",
    expect: [],
    nearMissFor: ["secret.aws-access-key-id", "secret.generic-assignment"],
  },
  {
    id: "checksums",
    kind: "negative",
    description: "Checksums labelled as such",
    text: "sha256: 9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08\nchecksum=5d41402abc4b2a76b9719d911017c592",
    expect: [],
    nearMissFor: ["secret.generic-assignment"],
  },
  {
    id: "secret-in-a-sentence",
    kind: "negative",
    description: "A quoted value with spaces under a secret-like name",
    text: 'secret = "my secret plan for the weekend"',
    expect: [],
    nearMissFor: ["secret.generic-assignment"],
  },
  {
    id: "masked-passwords",
    kind: "negative",
    description: "Passwords that are already masked",
    text: "password: ********\nPassword: ••••••••\nDB_PASSWORD=[redacted]",
    expect: [],
    nearMissFor: ["secret.password-assignment"],
  },
  {
    id: "i18n-strings",
    kind: "negative",
    description: "Interface text in a translation file",
    text: '{"password": "Password", "forgot_password": "Forgot your password?", "password_hint": "At least 12 characters"}',
    expect: [],
    nearMissFor: ["secret.password-assignment"],
  },
  {
    id: "jwt-prefix-in-prose",
    kind: "negative",
    description: "The start of a JWT header mentioned in text",
    text: `A JWT header starts with ${p("ey", "JhbGciOi")} because it is base64 JSON.`,
    expect: [],
    nearMissFor: ["secret.jwt"],
  },
  {
    id: "cli-flags",
    kind: "negative",
    description: "Command-line flags that mention passwords",
    text: "docker login --password-stdin\nmyapp --password-file=/run/secrets/db --token-ttl=3600",
    expect: [],
    nearMissFor: ["secret.password-assignment", "secret.generic-assignment"],
  },
  {
    id: "comparisons",
    kind: "negative",
    description: "Comparisons, not assignments",
    text: 'if (password == "") return;\nif token != expected:\n    raise ValueError()',
    expect: [],
    nearMissFor: ["secret.password-assignment", "secret.generic-assignment"],
  },
  {
    id: "times-and-ports",
    kind: "negative",
    description: "Times and host:port pairs",
    text: "Started 12:30:45, listening on localhost:8080 and db.example.com:5432",
    expect: [],
    nearMissFor: ["secret.url-password"],
  },
];

// --- Known false positives -------------------------------------------------

const knownFalsePositives: SecretFixture[] = [
  {
    id: "csrf-token",
    kind: "known-false-positive",
    description: "A CSRF token in JSON",
    text: `{"csrf_token": "${synth(HEX, 32, 210)}"}`,
    expect: [{ ruleId: "secret.generic-assignment", secret: synth(HEX, 32, 210) }],
    why: "A long random value under a name ending in 'token'. CSRF tokens are short-lived and tied to one session, so sharing one is low risk, but the rule cannot tell them apart from API tokens.",
  },
  {
    id: "pagination-token",
    kind: "known-false-positive",
    description: "A pagination cursor in an API response",
    text: `{"items": [], "next_page_token": "${synth(BASE64URL, 40, 211)}"}`,
    expect: [{ ruleId: "secret.generic-assignment", secret: synth(BASE64URL, 40, 211) }],
    why: "Page cursors are random-looking and named 'token', but grant no access. Common in API responses people paste into issues.",
  },
  {
    id: "aws-docs-example",
    kind: "known-false-positive",
    description: "AWS's own example key ID quoted in documentation",
    text: `For example, ${AWS_DOC_KEY_ID} is the format of an access key ID.`,
    expect: [{ ruleId: "secret.aws-access-key-id", secret: AWS_DOC_KEY_ID }],
    why: "Vendor example values have the real format. Flagging them is deliberate: the rule cannot know which values are published examples without a list, and a list would miss others.",
  },
  {
    id: "test-password-literal",
    kind: "known-false-positive",
    description: "A password literal in a unit test",
    text: 'const password = "hunter2-test-only";\nexpect(login("jo", password)).toBe(true);',
    expect: [{ ruleId: "secret.password-assignment", secret: "hunter2-test-only" }],
    why: "Test passwords look exactly like real ones. Code with literal passwords is worth a second look even in tests.",
  },
  {
    id: "docs-example-jwt",
    kind: "known-false-positive",
    description: "A sample JWT from documentation",
    text: `Paste a token such as ${docsJwt} into the debugger.`,
    expect: [{ ruleId: "secret.jwt", secret: docsJwt }],
    why: "Published sample tokens are structurally real JWTs. Whether one is expired or a demo cannot be told from the text.",
  },
];

export const secretFixtures: readonly SecretFixture[] = [...positives, ...negatives, ...knownFalsePositives];
