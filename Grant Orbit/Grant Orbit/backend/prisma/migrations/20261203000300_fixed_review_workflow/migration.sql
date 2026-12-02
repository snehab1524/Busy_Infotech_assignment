ALTER TABLE "ReviewAssignment" ADD COLUMN "declineReason" TEXT;

ALTER TABLE "ReviewScore" ALTER COLUMN "score" DROP NOT NULL;

INSERT INTO "ReviewCriterion" ("id", "fundingRoundId", "name", "description", "weight", "maxScore")
SELECT
    'fixed-' || md5(funding_round."id" || ':' || required."name"),
    funding_round."id",
    required."name",
    required."description",
    1,
    5
FROM "FundingRound" AS funding_round
CROSS JOIN (VALUES
    ('Impact', 'Expected benefit to the people and communities served.'),
    ('Feasibility', 'Realism of the proposed activities, timeline, and delivery plan.'),
    ('Budget Justification', 'Clarity and appropriateness of the requested budget.')
) AS required("name", "description")
WHERE NOT EXISTS (
    SELECT 1
    FROM "ReviewCriterion" AS existing
    WHERE existing."fundingRoundId" = funding_round."id"
      AND existing."name" = required."name"
);
