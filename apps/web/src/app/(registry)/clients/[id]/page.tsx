import Link from "next/link";
import { notFound } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getClient } from "@/features/registration/clients";
import { prisma } from "@/server/db";
import { DeleteDialog } from "../../_components/delete-dialog";
import { NoMembership } from "../../_components/no-membership";
import { RecordStamp } from "../../_components/record-stamp";
import { requireRegistryPageContext } from "../../_lib/context";
import { deleteClient } from "../actions";

// クライアントの詳細（docs/designdoc/registration.md の「画面」の /clients/<id>）。
// 相手と案件の 2 つの一覧を名前順に出す。案件の詳細と登録の画面は #51 で作る。

export const metadata = { title: "クライアント | bellup" };

export default async function ClientPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const context = await requireRegistryPageContext(`/clients/${id}`);
  if (!context) return <NoMembership />;

  const client = await getClient(prisma, context.organizationId, id);
  if (!client) notFound();

  return (
    <main className="grid gap-6">
      <div className="grid gap-1">
        <p className="text-sm text-muted-foreground">
          <Link href="/clients" className="hover:text-foreground hover:underline">
            クライアント
          </Link>
        </p>
        <h1 className="text-2xl font-semibold tracking-tight break-words">{client.name}</h1>
      </div>

      <Card>
        <CardContent className="grid gap-4">
          <RecordStamp createdBy={client.createdBy} createdAt={client.createdAt} updatedAt={client.updatedAt} />
          <div className="flex flex-wrap items-start gap-2">
            <Button asChild variant="outline">
              <Link href={`/clients/${client.id}/edit`}>編集</Link>
            </Button>
            <DeleteDialog name={client.name} action={deleteClient.bind(null, client.id)} />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>
            <h2>相手</h2>
          </CardTitle>
          <CardAction>
            <Button asChild size="sm">
              <Link href={`/contacts/new?clientId=${client.id}`}>相手を登録</Link>
            </Button>
          </CardAction>
        </CardHeader>
        <CardContent>
          {client.contacts.length === 0 ? (
            <p className="text-sm text-muted-foreground">相手が登録されていません</p>
          ) : (
            <ul aria-label="相手の一覧" className="divide-y rounded-md border">
              {client.contacts.map((contact) => (
                <li key={contact.id}>
                  <Link
                    href={`/contacts/${contact.id}`}
                    className="grid gap-0.5 px-4 py-3 text-sm transition-colors hover:bg-accent"
                  >
                    <span className="font-medium">{contact.name}</span>
                    <span className="text-muted-foreground break-all">
                      {[contact.title, contact.email].filter(Boolean).join("・") || "—"}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>
            <h2>案件</h2>
          </CardTitle>
          <CardAction>
            <Button asChild size="sm">
              <Link href={`/projects/new?clientId=${client.id}`}>案件を登録</Link>
            </Button>
          </CardAction>
        </CardHeader>
        <CardContent>
          {client.projects.length === 0 ? (
            <p className="text-sm text-muted-foreground">案件が登録されていません</p>
          ) : (
            <ul aria-label="案件の一覧" className="divide-y rounded-md border">
              {client.projects.map((project) => (
                <li key={project.id}>
                  <Link
                    href={`/projects/${project.id}`}
                    className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-3 text-sm transition-colors hover:bg-accent"
                  >
                    <span className="font-medium">{project.name}</span>
                    <span className="text-muted-foreground">資料 {project.sourceCount} 件</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </main>
  );
}
