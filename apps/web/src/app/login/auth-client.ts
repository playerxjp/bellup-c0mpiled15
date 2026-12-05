import { organizationClient } from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";

// ブラウザーでは baseURL を省くといまの origin（/api/auth）を使う。Preview でも URL を書かずに済む。
// ログインは Route Handler に掛けた試行の制限を通すため、Server Action ではなくここから呼ぶ（設計メモ「ログイン」）。
// 招待の受け入れ（/invite/<id>）も同じ理由でここから organization の操作を呼ぶ（docs/designdoc/admin-console.md）。
export const authClient = createAuthClient({ plugins: [organizationClient()] });
