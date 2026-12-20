---
name: Missed detection
about: Something risky was pasted and no check fired
title: "Missed detection: <kind of risk>"
---

<!--
Never paste a real secret, real personal data or a live malicious command,
even a revoked or defanged one. Build a synthetic example with the same
shape: example.com and example.invalid hosts, AWS's documentation keys,
payment providers' test card numbers, made-up names. For a malicious
command, point it at example.invalid and make it do nothing harmful, such as
echo. See AGENTS.md, "Test fixtures".

Personal data and lookalike links are planned, not live yet, so a miss there
is expected for now; a request for them is still welcome.
-->

**Kind of risk**
<!-- A secret format, a dangerous command, hidden text, or something new. -->

**Synthetic text that should have been flagged**

```
paste a made-up example here
```

**Why it is risky**
<!-- What could happen if someone pasted the real thing, and where. -->

**Where you saw it, and how common it is**
<!-- Extension or playground. Is this shape common where you work? -->
