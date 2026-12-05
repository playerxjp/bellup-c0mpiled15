import { createAuthClient } from "better-auth/react";

// ブラウザーでは baseURL を省くといまの origin（/api/auth）を使う。Preview でも URL を書かずに済む。
// ログインは Route Handler に掛けた試行の制限を通すため、Server Action ではなくここから呼ぶ（設計メモ「ログイン」）。
export const authClient = createAuthClient();
