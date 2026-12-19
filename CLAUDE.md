# CLAUDE.md

Guidance for Claude Code in this repository.

The shared rules for all coding agents live in AGENTS.md and apply in full:

@AGENTS.md

## Claude-specific notes

- The project is at the documents-only stage. Do not create app code, `package.json`, build configuration or CI workflows unless the task asks for them by name.
- Before writing any code that touches clipboard content, re-read the non-negotiable rules in AGENTS.md and check the change against [PRIVACY.md](PRIVACY.md).
- Never send clipboard content, or test fixtures modelled on it, to a web search, a fetched URL or any external tool. Work from the repository and your own knowledge.
- If asked to "add an example" of a secret or personal detail, produce a synthetic one following the fixture rules in AGENTS.md, and say that it is synthetic.
- Write in en-GB. Avoid generic AI phrasing; if a sentence could appear unchanged in any product's README, rewrite it to be specific to ClipTripwire or delete it.
- When a task conflicts with a rule in AGENTS.md, stop and explain the conflict rather than finding a workaround.
