-- CreateEnum
CREATE TYPE "ReplyDraftFailureReason" AS ENUM ('generation_failed');

-- CreateTable
CREATE TABLE "reply_draft_failure" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "userId" TEXT,
    "reason" "ReplyDraftFailureReason" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "reply_draft_failure_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "usage_report_view" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "userId" TEXT,
    "days" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "usage_report_view_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "reply_draft_failure_organizationId_createdAt_idx" ON "reply_draft_failure"("organizationId", "createdAt");

-- CreateIndex
CREATE INDEX "usage_report_view_organizationId_createdAt_idx" ON "usage_report_view"("organizationId", "createdAt");

-- AddForeignKey
ALTER TABLE "reply_draft_failure" ADD CONSTRAINT "reply_draft_failure_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reply_draft_failure" ADD CONSTRAINT "reply_draft_failure_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "usage_report_view" ADD CONSTRAINT "usage_report_view_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "usage_report_view" ADD CONSTRAINT "usage_report_view_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;
