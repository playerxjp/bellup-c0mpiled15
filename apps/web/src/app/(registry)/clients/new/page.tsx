import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { NoMembership } from "../../_components/no-membership";
import { requireRegistryPageContext } from "../../_lib/context";
import { createClient } from "../actions";
import { ClientForm } from "../client-form";

// クライアントの登録（docs/designdoc/registration.md の「画面」の /clients/new）

export const metadata = { title: "クライアントを登録 | bellup" };

export default async function NewClientPage() {
  const context = await requireRegistryPageContext("/clients/new");
  if (!context) return <NoMembership />;

  return (
    <main className="mx-auto w-full max-w-xl">
      <Card>
        <CardHeader>
          <CardTitle>
            <h1 className="text-xl">クライアントを登録</h1>
          </CardTitle>
        </CardHeader>
        <CardContent>
          <ClientForm action={createClient} cancelHref="/clients" />
        </CardContent>
      </Card>
    </main>
  );
}
