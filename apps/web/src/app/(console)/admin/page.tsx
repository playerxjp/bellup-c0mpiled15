import { redirect } from "next/navigation";
import { requireAdminPage } from "@/server/auth/context";

// /admin はメンバーのタブに移る。member には管理画面があることも見せない（404）

export default async function AdminPage() {
  await requireAdminPage("/admin");
  redirect("/admin/members");
}
