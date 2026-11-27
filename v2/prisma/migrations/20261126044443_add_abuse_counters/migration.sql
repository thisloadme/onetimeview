-- CreateEnum
CREATE TYPE "AbuseCounterKind" AS ENUM ('GUEST_CREATE', 'PASSWORD_ATTEMPT');

-- CreateTable
CREATE TABLE "AbuseCounter" (
    "id" TEXT NOT NULL,
    "bucketDigest" TEXT NOT NULL,
    "kind" "AbuseCounterKind" NOT NULL,
    "periodStart" TIMESTAMP(3) NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AbuseCounter_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AbuseCounter_periodStart_idx" ON "AbuseCounter"("periodStart");

-- CreateIndex
CREATE UNIQUE INDEX "AbuseCounter_bucketDigest_kind_periodStart_key" ON "AbuseCounter"("bucketDigest", "kind", "periodStart");
