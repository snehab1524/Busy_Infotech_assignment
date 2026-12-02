ALTER TYPE "ApplicationStatus" ADD VALUE 'ASSIGNED';
ALTER TYPE "ApplicationStatus" ADD VALUE 'DECIDED';

ALTER TABLE "Application"
ADD COLUMN "submissionDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

CREATE INDEX "Application_submissionDate_idx" ON "Application"("submissionDate");
