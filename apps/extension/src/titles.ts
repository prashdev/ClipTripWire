// Names a rule without a finding to hand, for the lists of ignored rules.

import { HTML_RULE_ID, ruleTitle } from "../../../packages/core/src/index.ts";

export function titleOf(ruleId: string): string {
  return ruleId === HTML_RULE_ID ? "Text hidden from view in a copy" : (ruleTitle(ruleId) ?? ruleId);
}
