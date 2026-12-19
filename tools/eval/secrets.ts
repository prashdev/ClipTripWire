// Evaluates the secrets pack against its synthetic fixtures.
//
//   node tools/eval/secrets.ts                 print the report
//   node tools/eval/secrets.ts --write <file>  also write it to <file>
//
// Exit code 1 if any rule is below its recall target, or if any finding is a
// false positive that is not listed as a known one. See evaluate.ts.

import { secretFixtures } from "../../packages/core/fixtures/secrets.fixtures.ts";
import pack from "../../packages/core/rules/secrets.json" with { type: "json" };
import { evaluatePack, runEvaluation } from "./evaluate.ts";
import { UNCOVERED_RISKS } from "./secrets-risks.ts";

const fixtures = secretFixtures.map((f) => ({ ...f, expect: f.expect.map((e) => ({ ruleId: e.ruleId, text: e.secret })) }));
runEvaluation(evaluatePack("Secrets", pack, fixtures, UNCOVERED_RISKS));
