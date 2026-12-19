// Evaluates the commands pack against its synthetic fixtures.
//
//   node tools/eval/commands.ts                 print the report
//   node tools/eval/commands.ts --write <file>  also write it to <file>
//
// Exit code 1 if any rule is below its recall target, or if any finding is a
// false positive that is not listed as a known one. See evaluate.ts.

import { commandFixtures } from "../../packages/core/fixtures/commands.fixtures.ts";
import pack from "../../packages/core/rules/commands.json" with { type: "json" };
import { evaluatePack, runEvaluation } from "./evaluate.ts";
import { UNCOVERED_RISKS } from "./commands-risks.ts";

const fixtures = commandFixtures.map((f) => ({ ...f, expect: f.expect.map((e) => ({ ruleId: e.ruleId, text: e.match })) }));
runEvaluation(evaluatePack("Commands", pack, fixtures, UNCOVERED_RISKS));
