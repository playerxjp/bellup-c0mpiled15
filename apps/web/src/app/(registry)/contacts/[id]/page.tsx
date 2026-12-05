import Link from "next/link";
import { notFound } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getContact } from "@/features/registration/contacts";
import { prisma } from "@/server/db";
import { DeleteDialog } from "../../_components/delete-dialog";
import { NoMembership } from "../../_components/no-membership";
import { RecordStamp } from "../../_components/record-stamp";
import { requireRegistryPageContext } from "../../_lib/context";
import { deleteContact } from "../actions";

// 相手の詳細（docs/designdoc/registration.md の「画面」の /contacts/<id>）。
// この相手しかいない案件があって削除できなければ、DeleteDialog が理由を出す。

export const metadata = { title: "相手 | bellup" };

export default async function ContactPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const context = await requireRegistryPageContext(`/contacts/${id}`);
  if (!context) return <NoMembership />;

  const contact = await getContact(prisma, context.organizationId, id);
  if (!contact) notFound();

  return (
    <main className="grid gap-6">
      <div className="grid gap-1">
        <p className="text-sm text-muted-foreground">
          <Link href={`/clients/${contact.client.id}`} className="hover:text-foreground hover:underline">
            {contact.client.name}
          </Link>
        </p>
        <h1 className="text-2xl font-semibold tracking-tight break-words">{contact.name}</h1>
      </div>

      <Card>
        <CardContent className="grid gap-4">
          <dl className="grid grid-cols-[max-content_1fr] gap-x-4 gap-y-1 text-sm">
            <dt className="font-medium text-muted-foreground">クライアント</dt>
            <dd>
              <Link href={`/clients/${contact.client.id}`} className="underline-offset-4 hover:underline">
                {contact.client.name}
              </Link>
            </dd>
            <dt className="font-medium text-muted-foreground">名前</dt>
            <dd className="break-words">{contact.name}</dd>
            <dt className="font-medium text-muted-foreground">立場</dt>
            <dd className="break-words">{contact.title ?? "—"}</dd>
            <dt className="font-medium text-muted-foreground">メールアドレス</dt>
            <dd className="break-all">{contact.email ?? "—"}</dd>
          </dl>
          <RecordStamp createdBy={contact.createdBy} createdAt={contact.createdAt} updatedAt={contact.updatedAt} />
          <div className="flex flex-wrap items-start gap-2">
            <Button asChild variant="outline">
              <Link href={`/contacts/${contact.id}/edit`}>編集</Link>
            </Button>
            <DeleteDialog name={contact.name} action={deleteContact.bind(null, contact.id)} />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>
            <h2>入っている案件</h2>
          </CardTitle>
        </CardHeader>
        <CardContent>
          {contact.projects.length === 0 ? (
            <p className="text-sm text-muted-foreground">案件に入っていません</p>
          ) : (
            <ul aria-label="入っている案件の一覧" className="divide-y rounded-md border">
              {contact.projects.map((project) => (
                <li key={project.id}>
                  <Link
                    href={`/projects/${project.id}`}
                    className="block px-4 py-3 text-sm font-medium transition-colors hover:bg-accent"
                  >
                    {project.name}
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
