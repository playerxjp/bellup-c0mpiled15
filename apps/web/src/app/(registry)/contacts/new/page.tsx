import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { listClients } from "@/features/registration/clients";
import { prisma } from "@/server/db";
import { NoMembership } from "../../_components/no-membership";
import { requireRegistryPageContext } from "../../_lib/context";
import { createContact } from "../actions";
import { ContactForm } from "../contact-form";

// 相手の登録（docs/designdoc/registration.md の「画面」の /contacts/new?clientId=<id>）。
// clientId が自分の組織のクライアントなら、そのクライアントを選んだ状態で開く。

export const metadata = { title: "相手を登録 | bellup" };

export default async function NewContactPage({
  searchParams,
}: {
  searchParams: Promise<{ clientId?: string | string[] }>;
}) {
  const { clientId: clientIdParam } = await searchParams;
  const requestedClientId = typeof clientIdParam === "string" ? clientIdParam : undefined;
  const pathname = requestedClientId
    ? `/contacts/new?${new URLSearchParams({ clientId: requestedClientId })}`
    : "/contacts/new";
  const context = await requireRegistryPageContext(pathname);
  if (!context) return <NoMembership />;

  const clients = await listClients(prisma, context.organizationId);
  const selected = clients.find((client) => client.id === requestedClientId);

  return (
    <main className="mx-auto w-full max-w-xl">
      <Card>
        <CardHeader>
          <CardTitle>
            <h1 className="text-xl">相手を登録</h1>
          </CardTitle>
        </CardHeader>
        <CardContent>
          <ContactForm
            action={createContact}
            clients={clients}
            defaultValues={{ clientId: selected?.id ?? "" }}
            cancelHref={selected ? `/clients/${selected.id}` : "/clients"}
          />
        </CardContent>
      </Card>
    </main>
  );
}
