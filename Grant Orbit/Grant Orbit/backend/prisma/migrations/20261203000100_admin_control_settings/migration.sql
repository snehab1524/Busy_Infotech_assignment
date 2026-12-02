CREATE TYPE "AccessRequestStatus" AS ENUM ('NONE', 'PENDING', 'APPROVED', 'REJECTED');

ALTER TABLE "User"
ADD COLUMN "accessRequestStatus" "AccessRequestStatus" NOT NULL DEFAULT 'NONE';

UPDATE "User"
SET "accessRequestStatus" = 'PENDING'
WHERE "role" = 'REVIEWER' AND "active" = false;

CREATE TABLE "SystemSettings" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "defaultReviewDueDays" INTEGER NOT NULL DEFAULT 14,
    "minimumSubmittedReviews" INTEGER NOT NULL DEFAULT 3,
    "defaultReviewerWorkload" INTEGER NOT NULL DEFAULT 5,
    "defaultCriterionMaxScore" INTEGER NOT NULL DEFAULT 5,
    "defaultCriterionWeight" INTEGER NOT NULL DEFAULT 1,
    "remindersEnabled" BOOLEAN NOT NULL DEFAULT true,
    "reminderLeadHours" INTEGER NOT NULL DEFAULT 24,
    "updatedById" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "SystemSettings_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "SystemSettings_singleton_check" CHECK ("id" = 1)
);

CREATE INDEX "SystemSettings_updatedById_idx" ON "SystemSettings"("updatedById");

ALTER TABLE "SystemSettings"
ADD CONSTRAINT "SystemSettings_updatedById_fkey"
FOREIGN KEY ("updatedById") REFERENCES "User"("id")
ON DELETE SET NULL ON UPDATE CASCADE;

INSERT INTO "SystemSettings" ("id") VALUES (1);
