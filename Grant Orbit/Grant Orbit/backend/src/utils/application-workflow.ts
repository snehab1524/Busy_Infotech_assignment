import { ApplicationStatus } from "@prisma/client";

const transitions: Record<ApplicationStatus, ApplicationStatus[]> = {
  DRAFT: ["SUBMITTED", "WITHDRAWN", "ARCHIVED"],
  SUBMITTED: ["ASSIGNED", "WITHDRAWN", "ARCHIVED"],
  ASSIGNED: ["UNDER_REVIEW", "ARCHIVED"],
  DECIDED: ["ARCHIVED"],
  UNDER_REVIEW: ["DECIDED", "ADDITIONAL_INFO_REQUIRED", "REJECTED"],
  SCREENING: ["UNDER_REVIEW", "ADDITIONAL_INFO_REQUIRED", "REJECTED"],
  ADDITIONAL_INFO_REQUIRED: ["SUBMITTED", "WITHDRAWN"],
  DECISION_PENDING: ["APPROVED", "REJECTED", "REVISION_REQUESTED", "UNDER_REVIEW"],
  REVISION_REQUESTED: ["SUBMITTED", "WITHDRAWN"],
  APPROVED: ["ARCHIVED"],
  REJECTED: ["ARCHIVED"],
  WITHDRAWN: ["ARCHIVED"],
  ARCHIVED: []
};

export function canTransitionApplication(from: ApplicationStatus, to: ApplicationStatus): boolean {
  return transitions[from].includes(to);
}

export type WeightedCriterionScore = { score: number; maxScore: number; weight: number };

export function weightedScore(scores: WeightedCriterionScore[]): number | null {
  if (!scores.length) return null;
  const totalWeight = scores.reduce((sum, item) => sum + item.weight, 0);
  if (totalWeight <= 0) throw new RangeError("Criterion weights must total more than zero");
  return Math.round(scores.reduce((sum, item) => sum + (item.score / item.maxScore) * item.weight * 100, 0) / totalWeight);
}
