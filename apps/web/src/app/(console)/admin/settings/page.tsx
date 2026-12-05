import { notFound } from "next/navigation";
import { Card, CardContent } from "@/components/ui/card";
import { requireAdminPage } from "@/server/auth/context";
import { prisma } from "@/server/db";
import { OrganizationNameForm } from "./organization-name-form";

// チームの設定（docs/designdoc/admin-console.md の「画面」の /admin/settings）。owner・admin だけが開ける（member は 404）。

export const metadata = { title: "チーム | bellup" };

export default async function SettingsPage() {
  const { organizationId } = await requireAdminPage("/admin/settings");
  const organization = await prisma.organization.findUnique({ where: { id: organizationId }, select: { name: true } });
  if (!organization) notFound();

  return (
    <main className="mx-auto grid w-full max-w-5xl gap-6 px-4 py-6">
      <h1 className="text-2xl font-semibold tracking-tight">チーム</h1>
      <Card>
        <CardContent>
          <OrganizationNameForm name={organization.name} />
        </CardContent>
      </Card>
    </main>
  );
}
