import { notFound } from "next/navigation";
import { Card, CardContent } from "@/components/ui/card";
import { getProject } from "@/features/registration/projects";
import { prisma } from "@/server/db";
import { NoMembership } from "../../_components/no-membership";
import { requireRegistryPageContext } from "../../_lib/context";
import { createSource } from "../actions";
import { SourceForm } from "../source-form";

// 資料の登録（docs/designdoc/registration.md の「画面」の `/sources/new?projectId=<id>`）

export default async function NewSourcePage({ searchParams }: { searchParams: Promise<{ projectId?: string }> }) {
  const { projectId } = await searchParams;
  const pathname = typeof projectId === "string" ? `/sources/new?projectId=${projectId}` : "/sources/new";
  const context = await requireRegistryPageContext(pathname);
  if (!context) return <NoMembership />;

  // 資料は案件から登録する。案件がない・他の組織の案件なら存在を知らせない
  if (typeof projectId !== "string" || projectId === "") notFound();
  const project = await getProject(prisma, context.organizationId, projectId);
  if (!project) notFound();

  return (
    <main className="mx-auto grid w-full max-w-3xl gap-6">
      <h1 className="text-2xl font-semibold tracking-tight">資料を登録</h1>
      <Card>
        <CardContent>
          <SourceForm
            project={{ id: project.id, name: project.name }}
            defaultValues={{ kind: "", name: "", body: "" }}
            action={createSource.bind(null, project.id)}
            cancelHref={`/projects/${project.id}`}
          />
        </CardContent>
      </Card>
    </main>
  );
}
