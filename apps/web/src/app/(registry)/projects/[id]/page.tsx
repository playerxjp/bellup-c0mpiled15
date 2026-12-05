import Link from "next/link";
import { notFound } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getProject } from "@/features/registration/projects";
import { PROJECT_SOURCES_MAX_COUNT, PROJECT_SOURCES_TOTAL_MAX_LENGTH } from "@/features/registration/schema";
import { prisma } from "@/server/db";
import { SOURCE_KIND_LABELS } from "../../../reply/messages";
import { DeleteDialog } from "../../_components/delete-dialog";
import { NoMembership } from "../../_components/no-membership";
import { RecordStamp } from "../../_components/record-stamp";
import { requireRegistryPageContext } from "../../_lib/context";
import { deleteProject } from "../actions";

// 案件の詳細（docs/designdoc/registration.md の「画面」の `/projects/<id>`）

const linkClass = "font-medium text-primary underline-offset-4 hover:underline";
const count = (value: number) => value.toLocaleString("en-US");

export default async function ProjectPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const context = await requireRegistryPageContext(`/projects/${id}`);
  if (!context) return <NoMembership />;

  const project = await getProject(prisma, context.organizationId, id);
  if (!project) notFound();

  return (
    <main className="grid gap-6">
      <div className="grid gap-2">
        <p className="text-sm text-muted-foreground">
          クライアント:{" "}
          <Link href={`/clients/${project.client.id}`} className={linkClass}>
            {project.client.name}
          </Link>
        </p>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <h1 className="text-2xl font-semibold tracking-tight break-all">{project.name}</h1>
          <div className="flex flex-wrap items-start gap-2">
            <Button asChild variant="outline">
              <Link href={`/projects/${project.id}/edit`}>編集</Link>
            </Button>
            <DeleteDialog name={project.name} action={deleteProject.bind(null, project.id)} />
          </div>
        </div>
        {project.summary && <p className="text-sm leading-relaxed break-all whitespace-pre-wrap">{project.summary}</p>}
      </div>

      <Card>
        <CardHeader>
          <CardTitle>
            <h2>相手</h2>
          </CardTitle>
        </CardHeader>
        <CardContent>
          <ul aria-label="案件の相手" className="divide-y rounded-md border">
            {project.contacts.map((contact) => (
              <li key={contact.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 px-4 py-3 text-sm">
                <Link href={`/contacts/${contact.id}`} className={linkClass}>
                  {contact.name}
                </Link>
                {contact.title && <span className="text-muted-foreground">{contact.title}</span>}
                {contact.email && <span className="break-all text-muted-foreground">{contact.email}</span>}
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>
            <h2>資料</h2>
          </CardTitle>
          <CardAction>
            <Button asChild size="sm">
              <Link href={`/sources/new?projectId=${project.id}`}>資料を登録</Link>
            </Button>
          </CardAction>
        </CardHeader>
        <CardContent className="grid gap-4">
          <p className="text-sm text-muted-foreground" data-testid="project-source-usage">
            資料 {project.sources.length} / {PROJECT_SOURCES_MAX_COUNT} 件、本文 {count(project.sourcesTotalLength)} /{" "}
            {count(PROJECT_SOURCES_TOTAL_MAX_LENGTH)} 文字
          </p>
          {project.sources.length === 0 ? (
            <p className="text-sm text-muted-foreground">資料が登録されていません</p>
          ) : (
            <ul aria-label="案件の資料" className="divide-y rounded-md border">
              {project.sources.map((source) => (
                <li key={source.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 px-4 py-3 text-sm">
                  <span className="text-muted-foreground">{SOURCE_KIND_LABELS[source.kind]}</span>
                  <Link href={`/sources/${source.id}`} className={`${linkClass} break-all`}>
                    {source.name}
                  </Link>
                  <span className="ml-auto text-muted-foreground">{count(source.bodyLength)} 文字</span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <RecordStamp createdBy={project.createdBy} createdAt={project.createdAt} updatedAt={project.updatedAt} />
    </main>
  );
}
