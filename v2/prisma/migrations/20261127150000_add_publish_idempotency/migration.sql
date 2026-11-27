CREATE TABLE "PublishAttempt" (
    "id" TEXT NOT NULL,
    "scopeDigest" TEXT NOT NULL,
    "keyDigest" TEXT NOT NULL,
    "requestDigest" TEXT NOT NULL,
    "shareId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PublishAttempt_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "PublishAttempt_shareId_key"
ON "PublishAttempt"("shareId");

CREATE UNIQUE INDEX "PublishAttempt_scopeDigest_keyDigest_key"
ON "PublishAttempt"("scopeDigest", "keyDigest");

ALTER TABLE "PublishAttempt"
ADD CONSTRAINT "PublishAttempt_shareId_fkey"
FOREIGN KEY ("shareId") REFERENCES "ShareLink"("id")
ON DELETE SET NULL ON UPDATE CASCADE;
