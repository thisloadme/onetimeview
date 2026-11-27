-- CreateTable
CREATE TABLE "SecretPayload" (
    "id" TEXT NOT NULL,
    "contentId" TEXT NOT NULL,
    "nonce" TEXT NOT NULL,
    "ciphertext" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SecretPayload_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "SecretPayload_contentId_key" ON "SecretPayload"("contentId");

-- AddForeignKey
ALTER TABLE "SecretPayload" ADD CONSTRAINT "SecretPayload_contentId_fkey" FOREIGN KEY ("contentId") REFERENCES "Content"("id") ON DELETE CASCADE ON UPDATE CASCADE;
