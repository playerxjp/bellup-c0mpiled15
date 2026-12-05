import { notFound } from "next/navigation";
import { Card, CardContent } from "@/components/ui/card";
import { getSource } from "@/features/registration/sources";
import { prisma } from "@/server/db";
import { NoMembership } from "../../../_components/no-membership";
import { requireRegistryPageContext } from "../../../_lib/context";
import { updateSource } from "../../actions";
import { SourceForm } from "../../source-form";

// 資料の編集（docs/designdoc/registration.md の「画面」の `/sources/<id>/edit`）。案件は変えられない

export default async function EditSourcePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const context = await requireRegistryPageContext(`/sources/${id}/edit`);
  if (!context) return <NoMembership />;

  const source = await getSource(prisma, context.organizationId, id);
  if (!source) notFound();

  return (
    <main className="mx-auto grid w-full max-w-3xl gap-6">
      <h1 className="text-2xl font-semibold tracking-tight">資料を編集</h1>
      <Card>
        <CardContent>
          <SourceForm
            project={source.project}
            defaultValues={{ kind: source.kind, name: source.name, body: source.body }}
            action={updateSource.bind(null, source.id)}
            cancelHref={`/sources/${source.id}`}
          />
        </CardContent>
      </Card>
    </main>
  );
}
