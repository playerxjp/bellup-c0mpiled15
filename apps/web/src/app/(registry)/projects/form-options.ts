import { listClients } from "@/features/registration/clients";
import { listContactsOfClient } from "@/features/registration/contacts";
import type { ContactOption } from "@/features/registration/types";
import { prisma } from "@/server/db";

/** 案件のフォームのクライアントの選択肢。クライアントを選ぶと、相手の選択肢がそのクライアントの相手に変わる */
export type ProjectClientOption = { id: string; name: string; contacts: ContactOption[] };

/** クライアント（名前順）と、それぞれの相手（名前順） */
export async function loadProjectClientOptions(organizationId: string): Promise<ProjectClientOption[]> {
  const clients = await listClients(prisma, organizationId);
  return Promise.all(
    clients.map(async (client) => ({
      id: client.id,
      name: client.name,
      contacts: client.contactCount === 0 ? [] : await listContactsOfClient(prisma, organizationId, client.id),
    })),
  );
}
