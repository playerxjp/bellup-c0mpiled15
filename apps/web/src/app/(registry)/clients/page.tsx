import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { listClients } from "@/features/registration/clients";
import { prisma } from "@/server/db";
import { NoMembership } from "../_components/no-membership";
import { requireRegistryPageContext } from "../_lib/context";

// クライアントの一覧（docs/designdoc/registration.md の「画面」の /clients）。名前順。

export const metadata = { title: "クライアント | bellup" };

export default async function ClientsPage() {
  const context = await requireRegistryPageContext("/clients");
  if (!context) return <NoMembership />;

  const clients = await listClients(prisma, context.organizationId);

  return (
    <main className="grid gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold tracking-tight">クライアント</h1>
        <Button asChild>
          <Link href="/clients/new">クライアントを登録</Link>
        </Button>
      </div>
      <Card className="py-0">
        <CardContent className="px-0">
          {clients.length === 0 ? (
            <p className="px-6 py-6 text-sm text-muted-foreground">クライアントが登録されていません</p>
          ) : (
            <ul aria-label="クライアントの一覧" className="divide-y">
              {clients.map((client) => (
                <li key={client.id}>
                  <Link
                    href={`/clients/${client.id}`}
                    className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-6 py-4 transition-colors hover:bg-accent"
                  >
                    <span className="font-medium">{client.name}</span>
                    <span className="text-sm text-muted-foreground">
                      相手 {client.contactCount} 人・案件 {client.projectCount} 件
                    </span>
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
