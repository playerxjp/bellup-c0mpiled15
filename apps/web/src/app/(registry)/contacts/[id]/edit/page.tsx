import { notFound } from "next/navigation";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { listClients } from "@/features/registration/clients";
import { getContact } from "@/features/registration/contacts";
import { prisma } from "@/server/db";
import { NoMembership } from "../../../_components/no-membership";
import { requireRegistryPageContext } from "../../../_lib/context";
import { updateContact } from "../../actions";
import { ContactForm } from "../../contact-form";

// 相手の編集（docs/designdoc/registration.md の「画面」の /contacts/<id>/edit）

export const metadata = { title: "相手を編集 | bellup" };

export default async function EditContactPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const context = await requireRegistryPageContext(`/contacts/${id}/edit`);
  if (!context) return <NoMembership />;

  const contact = await getContact(prisma, context.organizationId, id);
  if (!contact) notFound();
  const clients = await listClients(prisma, context.organizationId);

  return (
    <main className="mx-auto w-full max-w-xl">
      <Card>
        <CardHeader>
          <CardTitle>
            <h1 className="text-xl">相手を編集</h1>
          </CardTitle>
        </CardHeader>
        <CardContent>
          <ContactForm
            action={updateContact.bind(null, contact.id)}
            clients={clients}
            defaultValues={{
              clientId: contact.client.id,
              name: contact.name,
              title: contact.title,
              email: contact.email,
            }}
            cancelHref={`/contacts/${contact.id}`}
          />
        </CardContent>
      </Card>
    </main>
  );
}
