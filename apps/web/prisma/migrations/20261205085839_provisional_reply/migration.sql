-- CreateEnum
CREATE TYPE "ReplyDraftMatchStatus" AS ENUM ('matched', 'provisional');

-- CreateEnum
CREATE TYPE "ReplyDraftSourceOrigin" AS ENUM ('source', 'reply_target', 'instruction');

-- AlterTable
ALTER TABLE "reply_draft" ADD COLUMN     "contactInferred" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "knownItems" JSONB,
ADD COLUMN     "matchStatus" "ReplyDraftMatchStatus" NOT NULL DEFAULT 'matched',
ADD COLUMN     "pendingItems" JSONB,
ALTER COLUMN "clientName" DROP NOT NULL,
ALTER COLUMN "contactName" DROP NOT NULL;

-- AlterTable
ALTER TABLE "reply_draft_source" ADD COLUMN     "origin" "ReplyDraftSourceOrigin" NOT NULL DEFAULT 'source',
ALTER COLUMN "kind" DROP NOT NULL;
