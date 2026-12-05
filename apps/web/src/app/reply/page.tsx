import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { resolveActiveOrganizationId } from "@/features/reply-draft/organization";
import { auth } from "@/server/auth";
import { prisma } from "@/server/db";
import { ReplyScreen } from "./reply-screen";

// 返信画面（docs/designdoc/reply-draft.md の「画面」）。デスクトップアプリが開く。Web のトップからはリンクしない。

export const metadata = { title: "返信案 | bellup" };
/** Server Action（actions.ts）の上限。AI の 30 秒に DB の読み書きを足しても収まるように */
export const maxDuration = 60;

export default async function ReplyPage() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect("/login?next=/reply");

  // 本番以外の画面にはシードのデータしかない前提で、架空のデータであることを示す
  const showDemoNotice = process.env.VERCEL_ENV !== "production";
  const organizationId = await resolveActiveOrganizationId(prisma, session);

  return (
    <>
      {organizationId ? (
        <ReplyScreen />
      ) : (
        <main>
          <h1>返信案</h1>
          <p>組織に所属していません</p>
        </main>
      )}
      {showDemoNotice && (
        <footer style={{ marginTop: "2rem", color: "#666", fontSize: "0.85rem" }}>Fictional demo data</footer>
      )}
    </>
  );
}
