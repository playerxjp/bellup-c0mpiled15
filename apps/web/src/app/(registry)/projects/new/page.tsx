import { notFound } from "next/navigation";
import { Card, CardContent } from "@/components/ui/card";
import { NoMembership } from "../../_components/no-membership";
import { requireRegistryPageContext } from "../../_lib/context";
import { createProject } from "../actions";
import { loadProjectClientOptions } from "../form-options";
import { ProjectForm } from "../project-form";

// 案件の登録（docs/designdoc/registration.md の「画面」の `/projects/new?clientId=<id>`）

export default async function NewProjectPage({ searchParams }: { searchParams: Promise<{ clientId?: string }> }) {
  const { clientId } = await searchParams;
  const pathname = typeof clientId === "string" ? `/projects/new?clientId=${clientId}` : "/projects/new";
  const context = await requireRegistryPageContext(pathname);
  if (!context) return <NoMembership />;

  const clients = await loadProjectClientOptions(context.organizationId);
  // 他の組織のクライアント・存在しない ID は存在を知らせない
  const selectedClientId = typeof clientId === "string" ? clientId : "";
  if (selectedClientId && !clients.some((client) => client.id === selectedClientId)) notFound();

  return (
    <main className="mx-auto grid w-full max-w-2xl gap-6">
      <h1 className="text-2xl font-semibold tracking-tight">案件を登録</h1>
      <Card>
        <CardContent>
          <ProjectForm
            clients={clients}
            defaultValues={{ clientId: selectedClientId, name: "", summary: "", contactIds: [] }}
            action={createProject}
            cancelHref={selectedClientId ? `/clients/${selectedClientId}` : "/clients"}
          />
        </CardContent>
      </Card>
    </main>
  );
}
