-- DropForeignKey
ALTER TABLE "ShareLink" DROP CONSTRAINT "ShareLink_contentId_fkey";

-- DropForeignKey
ALTER TABLE "ShareLink" DROP CONSTRAINT "ShareLink_contentVersionId_fkey";

-- CreateIndex
CREATE UNIQUE INDEX "Content_id_workspaceId_key" ON "Content"("id", "workspaceId");

-- CreateIndex
CREATE UNIQUE INDEX "ContentVersion_id_contentId_key" ON "ContentVersion"("id", "contentId");

-- AddForeignKey
ALTER TABLE "ShareLink" ADD CONSTRAINT "ShareLink_contentId_workspaceId_fkey" FOREIGN KEY ("contentId", "workspaceId") REFERENCES "Content"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShareLink" ADD CONSTRAINT "ShareLink_contentVersionId_contentId_fkey" FOREIGN KEY ("contentVersionId", "contentId") REFERENCES "ContentVersion"("id", "contentId") ON DELETE RESTRICT ON UPDATE CASCADE;
