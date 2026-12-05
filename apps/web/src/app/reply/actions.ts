"use server";

import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { createReplyGenerator } from "@/features/reply-draft/ai";
import { resolveActiveOrganizationId } from "@/features/reply-draft/organization";
import {
  type ReplyDraftActionDeps,
  type ReplyDraftActor,
  runGenerateReplyDraft,
  runRecordReplyCopy,
} from "@/features/reply-draft/service";
import { AI_STUB_COOKIE, shouldUseAiStub } from "@/features/reply-draft/stub";
import type { GenerateReplyDraftResult, RecordReplyCopyResult } from "@/features/reply-draft/types";
import { AuthorizationError, requireMembership, requireSession } from "@/server/auth/guard";
import { prisma } from "@/server/db";

// 返信画面の Server Action（docs/designdoc/reply-draft.md の「API」）。
// 入力の検証・認可の順序と結果の返し方は src/features/reply-draft/service.ts にあり、Vitest で確かめる。
// この返信で追加した資料（`attachments`、docs/designdoc/reply-attachments.md の「API」）も同じ入力で受け取り、
// `requireMembership` を呼んでから検証する。
// AI の 30 秒に DB の読み書きを足しても収まるよう、page.tsx で maxDuration を 60 秒にしている。

/** いまの組織を決め、所属を確かめる。役割による差はない */
async function authorize(): Promise<ReplyDraftActor> {
  const session = await requireSession();
  const organizationId = await resolveActiveOrganizationId(prisma, session);
  if (!organizationId) throw new AuthorizationError("forbidden");
  await requireMembership(organizationId, ["owner", "admin", "member"]);
  return { organizationId, userId: session.user.id };
}

const deps: ReplyDraftActionDeps = { db: prisma, authorize };

export async function generateReplyDraft(input: unknown): Promise<GenerateReplyDraftResult> {
  const result = await runGenerateReplyDraft(
    {
      ...deps,
      async createGenerator() {
        const useStub = shouldUseAiStub({
          vercelEnv: process.env.VERCEL_ENV,
          stubCookie: (await cookies()).get(AI_STUB_COOKIE)?.value,
        });
        return createReplyGenerator({ useStub });
      },
    },
    input,
  );
  if (!result.ok && result.reason === "not_found") notFound();
  return result;
}

export async function recordReplyCopy(input: unknown): Promise<RecordReplyCopyResult> {
  const result = await runRecordReplyCopy(deps, input);
  if (!result.ok && result.reason === "not_found") notFound();
  return result;
}
