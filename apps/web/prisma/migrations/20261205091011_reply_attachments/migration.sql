-- CreateEnum
CREATE TYPE "AttachmentMethod" AS ENUM ('paste', 'file');

-- CreateEnum
CREATE TYPE "AttachmentFileFormat" AS ENUM ('pdf', 'docx', 'txt', 'md');

-- AlterTable
ALTER TABLE "reply_draft_source" ADD COLUMN     "attachmentId" TEXT,
ADD COLUMN     "page" INTEGER;

-- CreateTable
CREATE TABLE "reply_draft_attachment" (
    "id" TEXT NOT NULL,
    "replyDraftId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "method" "AttachmentMethod" NOT NULL,
    "kind" "SourceKind" NOT NULL,
    "name" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "fileFormat" "AttachmentFileFormat",
    "fileSize" INTEGER,
    "pageOffsets" INTEGER[],
    "cited" BOOLEAN NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "reply_draft_attachment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "reply_draft_attachment_replyDraftId_position_key" ON "reply_draft_attachment"("replyDraftId", "position");

-- CreateIndex
CREATE INDEX "reply_draft_source_attachmentId_idx" ON "reply_draft_source"("attachmentId");

-- AddForeignKey
ALTER TABLE "reply_draft_source" ADD CONSTRAINT "reply_draft_source_attachmentId_fkey" FOREIGN KEY ("attachmentId") REFERENCES "reply_draft_attachment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reply_draft_attachment" ADD CONSTRAINT "reply_draft_attachment_replyDraftId_fkey" FOREIGN KEY ("replyDraftId") REFERENCES "reply_draft"("id") ON DELETE CASCADE ON UPDATE CASCADE;
