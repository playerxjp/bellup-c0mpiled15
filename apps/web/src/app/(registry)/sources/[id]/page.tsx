import Link from "next/link";
import { notFound } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getSource } from "@/features/registration/sources";
import { prisma } from "@/server/db";
import { SOURCE_KIND_LABELS } from "../../../reply/messages";
import { DeleteDialog } from "../../_components/delete-dialog";
import { NoMembership } from "../../_components/no-membership";
import { RecordStamp } from "../../_components/record-stamp";
import { requireRegistryPageContext } from "../../_lib/context";
import { deleteSource } from "../actions";

// 資料の詳細（docs/designdoc/registration.md の「画面」の `/sources/<id>`）。本文は改行を保って表示する

export default async function SourcePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const context = await requireRegistryPageContext(`/sources/${id}`);
  if (!context) return <NoMembership />;

  const source = await getSource(prisma, context.organizationId, id);
  if (!source) notFound();

  return (
    <main className="grid gap-6">
      <div className="grid gap-2">
        <p className="text-sm text-muted-foreground">
          案件:{" "}
          <Link
            href={`/projects/${source.project.id}`}
            className="font-medium text-primary underline-offset-4 hover:underline"
          >
            {source.project.name}
          </Link>
        </p>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="grid gap-1">
            <p className="text-sm text-muted-foreground" data-testid="source-kind">
              {SOURCE_KIND_LABELS[source.kind]}
            </p>
            <h1 className="text-2xl font-semibold tracking-tight break-all">{source.name}</h1>
          </div>
          <div className="flex flex-wrap items-start gap-2">
            <Button asChild variant="outline">
              <Link href={`/sources/${source.id}/edit`}>編集</Link>
            </Button>
            <DeleteDialog name={source.name} action={deleteSource.bind(null, source.id)} />
          </div>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>
            <h2>本文</h2>
          </CardTitle>
        </CardHeader>
        <CardContent>
          <p data-testid="source-body" className="text-sm leading-relaxed break-all whitespace-pre-wrap">
            {source.body}
          </p>
        </CardContent>
      </Card>

      <RecordStamp createdBy={source.createdBy} createdAt={source.createdAt} updatedAt={source.updatedAt} />
    </main>
  );
}
