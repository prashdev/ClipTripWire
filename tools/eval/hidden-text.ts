// Evaluates the hidden-text pack against its synthetic fixtures.
//
//   node tools/eval/hidden-text.ts                 print the report
//   node tools/eval/hidden-text.ts --write <file>  also write it to <file>
//
// Exit code 1 if any rule is below its recall target, or if any finding is a
// false positive that is not listed as a known one. See evaluate.ts.

import { hiddenTextFixtures } from "../../packages/core/fixtures/hidden-text.fixtures.ts";
import pack from "../../packages/core/rules/hidden-text.json" with { type: "json" };
import { evaluatePack, runEvaluation } from "./evaluate.ts";
import { UNCOVERED_RISKS } from "./hidden-text-risks.ts";

const fixtures = hiddenTextFixtures.map((f) => ({ ...f, expect: f.expect.map((e) => ({ ruleId: e.ruleId, text: e.match })) }));
runEvaluation(evaluatePack("Hidden-text", pack, fixtures, UNCOVERED_RISKS));
