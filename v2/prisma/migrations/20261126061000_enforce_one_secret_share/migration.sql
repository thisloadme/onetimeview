ALTER TABLE "ShareLink"
ADD COLUMN "secretContentId" TEXT;

CREATE UNIQUE INDEX "ShareLink_secretContentId_key"
ON "ShareLink"("secretContentId");

ALTER TABLE "ShareLink"
ADD CONSTRAINT "ShareLink_secretContentId_fkey"
FOREIGN KEY ("secretContentId") REFERENCES "SecretPayload"("contentId")
ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "ShareLink"
ADD CONSTRAINT "ShareLink_secretContentId_matches_contentId_check"
CHECK ("secretContentId" IS NULL OR "secretContentId" = "contentId");
