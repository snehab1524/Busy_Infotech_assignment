import type { Prisma } from "@prisma/client";

export const REQUIRED_REVIEW_CRITERIA = [
  { name: "Impact", description: "Expected benefit to the people and communities served.", weight: 1, maxScore: 5 },
  { name: "Feasibility", description: "Realism of the proposed activities, timeline, and delivery plan.", weight: 1, maxScore: 5 },
  { name: "Budget Justification", description: "Clarity and appropriateness of the requested budget.", weight: 1, maxScore: 5 }
] as const;

export async function ensureRequiredReviewCriteria(tx: Prisma.TransactionClient, fundingRoundId: string) {
  for (const criterion of REQUIRED_REVIEW_CRITERIA) {
    await tx.reviewCriterion.upsert({
      where: { fundingRoundId_name: { fundingRoundId, name: criterion.name } },
      update: {},
      create: { ...criterion, fundingRoundId }
    });
  }
}
