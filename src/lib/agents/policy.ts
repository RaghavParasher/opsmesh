import type {
  IncidentSeverity,
  PatchSynthesizerOutput,
  PolicyEvaluation,
  RootCauseOutput,
  VerificationOutput
} from "@/lib/types";

export interface PolicyInput {
  severity: IncidentSeverity;
  rootCause: RootCauseOutput;
  patch: PatchSynthesizerOutput;
  verification: VerificationOutput;
  autoApproveLowRisk?: boolean;
}

/**
 * Evaluates patch blast radius, verification status, and model confidence
 * to enforce Human-in-the-Loop (HITL) governance before PR publication.
 */
export function evaluatePatchPolicy(input: PolicyInput): PolicyEvaluation {
  const reasons: string[] = [];
  let riskScore = 10;

  if (!input.verification.passed) {
    riskScore += 55;
    reasons.push("Verification suite reported failing checks.");
  }

  if (input.patch.touchesCriticalPath) {
    riskScore += 28;
    reasons.push("Patch modifies a critical production execution path.");
  }

  if (input.severity === "sev1") {
    riskScore += 18;
    reasons.push("Incident is classified SEV-1 (high customer impact).");
  } else if (input.severity === "sev2") {
    riskScore += 8;
  }

  if (input.patch.linesChanged > 25) {
    riskScore += 16;
    reasons.push(`Patch modifies ${input.patch.linesChanged} lines (> 25 threshold).`);
  }

  if (input.rootCause.blastRadius === "high") {
    riskScore += 18;
    reasons.push("Root-cause blast radius is high.");
  }

  const avgConfidence =
    (input.rootCause.confidence + input.patch.confidence) / 2;
  if (avgConfidence < 0.8) {
    riskScore += 22;
    reasons.push(
      `Combined agent confidence (${Math.round(avgConfidence * 100)}%) is below 80% threshold.`
    );
  }

  riskScore = Math.min(100, Math.max(0, Math.round(riskScore)));

  if (!input.verification.passed || riskScore >= 85) {
    return {
      riskScore,
      requiresHumanApproval: true,
      reasons: reasons.length > 0 ? reasons : ["Risk score exceeded autonomous threshold."],
      recommendedAction: "block_and_escalate"
    };
  }

  const canAutoMerge = Boolean(input.autoApproveLowRisk) && riskScore < 35;

  if (canAutoMerge) {
    return {
      riskScore,
      requiresHumanApproval: false,
      reasons: [
        "All verification checks passed and risk score is within low-risk auto-merge budget (< 35)."
      ],
      recommendedAction: "auto_merge_eligible"
    };
  }

  return {
    riskScore,
    requiresHumanApproval: true,
    reasons:
      reasons.length > 0
        ? reasons
        : ["Standard HITL governance requires engineer sign-off before production PR merge."],
    recommendedAction: "human_review_required"
  };
}
