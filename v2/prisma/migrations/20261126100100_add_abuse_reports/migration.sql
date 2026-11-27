CREATE TYPE "AbuseReportCategory" AS ENUM (
    'SPAM',
    'PHISHING',
    'HARASSMENT',
    'NON_CONSENSUAL',
    'OTHER'
);

CREATE TABLE "AbuseReport" (
    "id" TEXT NOT NULL,
    "shareId" TEXT NOT NULL,
    "category" "AbuseReportCategory" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AbuseReport_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "AbuseReport_shareId_createdAt_idx" ON "AbuseReport"("shareId", "createdAt");

ALTER TABLE "AbuseReport"
ADD CONSTRAINT "AbuseReport_shareId_fkey"
FOREIGN KEY ("shareId") REFERENCES "ShareLink"("id") ON DELETE CASCADE ON UPDATE CASCADE;
