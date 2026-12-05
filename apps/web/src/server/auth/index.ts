import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { nextCookies } from "better-auth/next-js";
import { organization } from "better-auth/plugins";
import { prisma } from "@/server/db";

// Preview ではデプロイごとに変わる URL を VERCEL_URL から組み立てる（bootstrap 1.6）
function resolveBaseURL() {
  if (process.env.BETTER_AUTH_URL) return process.env.BETTER_AUTH_URL;
  if (process.env.VERCEL_URL) return `https://${process.env.VERCEL_URL}`;
  return "http://localhost:3000";
}

// .env.example の値のままデプロイされるのを防ぐ
if (
  process.env.VERCEL_ENV &&
  (!process.env.BETTER_AUTH_SECRET || process.env.BETTER_AUTH_SECRET.startsWith("change-me"))
) {
  throw new Error("BETTER_AUTH_SECRET must be set to an environment-specific random value on Vercel");
}

export const auth = betterAuth({
  baseURL: resolveBaseURL(),
  database: prismaAdapter(prisma, { provider: "postgresql" }),
  emailAndPassword: { enabled: true },
  // サーバーレスではメモリ保存が効かないため DB に保存する（bootstrap 1.6）
  rateLimit: {
    enabled: true,
    storage: "database",
    customRules: {
      "/sign-in/email": { window: 60, max: 5 },
      "/organization/accept-invitation": { window: 60, max: 5 },
    },
  },
  plugins: [
    // 招待の有効期限は既定（48時間）。変えるときは invitationExpiresIn（秒）を指定する（bootstrap 1.6）
    organization(),
    // Server Action から Cookie を設定するため最後に置く
    nextCookies(),
  ],
});
