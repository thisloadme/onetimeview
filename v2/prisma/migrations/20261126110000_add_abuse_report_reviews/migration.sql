CREATE TYPE "AbuseReviewAction" AS ENUM ('DISABLE_SHARE', 'DISMISS_REPORT');

CREATE TABLE "AbuseReportReview" (
    "id" TEXT NOT NULL,
    "reportId" TEXT NOT NULL,
    "actorUserId" TEXT NOT NULL,
    "action" "AbuseReviewAction" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AbuseReportReview_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "AbuseReportReview_reportId_key"
ON "AbuseReportReview"("reportId");

CREATE INDEX "AbuseReportReview_actorUserId_createdAt_idx"
ON "AbuseReportReview"("actorUserId", "createdAt");

ALTER TABLE "AbuseReportReview"
ADD CONSTRAINT "AbuseReportReview_reportId_fkey"
FOREIGN KEY ("reportId") REFERENCES "AbuseReport"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "AbuseReportReview"
ADD CONSTRAINT "AbuseReportReview_actorUserId_fkey"
FOREIGN KEY ("actorUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
