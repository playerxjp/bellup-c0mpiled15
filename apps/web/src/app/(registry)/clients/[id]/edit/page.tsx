import { notFound } from "next/navigation";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getClient } from "@/features/registration/clients";
import { prisma } from "@/server/db";
import { NoMembership } from "../../../_components/no-membership";
import { requireRegistryPageContext } from "../../../_lib/context";
import { updateClient } from "../../actions";
import { ClientForm } from "../../client-form";

// クライアントの編集（docs/designdoc/registration.md の「画面」の /clients/<id>/edit）

export const metadata = { title: "クライアントを編集 | bellup" };

export default async function EditClientPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const context = await requireRegistryPageContext(`/clients/${id}/edit`);
  if (!context) return <NoMembership />;

  const client = await getClient(prisma, context.organizationId, id);
  if (!client) notFound();

  return (
    <main className="mx-auto w-full max-w-xl">
      <Card>
        <CardHeader>
          <CardTitle>
            <h1 className="text-xl">クライアントを編集</h1>
          </CardTitle>
        </CardHeader>
        <CardContent>
          <ClientForm
            action={updateClient.bind(null, client.id)}
            defaultValues={{ name: client.name }}
            cancelHref={`/clients/${client.id}`}
          />
        </CardContent>
      </Card>
    </main>
  );
}
