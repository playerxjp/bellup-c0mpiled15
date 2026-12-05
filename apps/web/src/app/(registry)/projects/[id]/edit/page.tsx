import { notFound } from "next/navigation";
import { Card, CardContent } from "@/components/ui/card";
import { getProject } from "@/features/registration/projects";
import { prisma } from "@/server/db";
import { NoMembership } from "../../../_components/no-membership";
import { requireRegistryPageContext } from "../../../_lib/context";
import { updateProject } from "../../actions";
import { loadProjectClientOptions } from "../../form-options";
import { ProjectForm } from "../../project-form";

// 案件の編集（docs/designdoc/registration.md の「画面」の `/projects/<id>/edit`）

export default async function EditProjectPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const context = await requireRegistryPageContext(`/projects/${id}/edit`);
  if (!context) return <NoMembership />;

  const [project, clients] = await Promise.all([
    getProject(prisma, context.organizationId, id),
    loadProjectClientOptions(context.organizationId),
  ]);
  if (!project) notFound();

  return (
    <main className="mx-auto grid w-full max-w-2xl gap-6">
      <h1 className="text-2xl font-semibold tracking-tight">案件を編集</h1>
      <Card>
        <CardContent>
          <ProjectForm
            clients={clients}
            defaultValues={{
              clientId: project.client.id,
              name: project.name,
              summary: project.summary,
              contactIds: project.contacts.map((contact) => contact.id),
            }}
            action={updateProject.bind(null, project.id)}
            cancelHref={`/projects/${project.id}`}
          />
        </CardContent>
      </Card>
    </main>
  );
}
