import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import { organization } from "better-auth/plugins";
import { prisma } from "@/server/db";
import { canSignUp } from "./sign-up-guard";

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
      "/sign-up/email": { window: 60, max: 5 },
    },
  },
  hooks: {
    // 招待されたメールアドレスだけがアカウントを作れる（docs/designdoc/admin-console.md）。
    // auth.api.signUpEmail にも効くので、シードは internalAdapter でユーザーを作る
    before: createAuthMiddleware(async (ctx) => {
      if (ctx.path !== "/sign-up/email") return;
      const email: unknown = ctx.body?.email;
      if (!(await canSignUp(prisma, typeof email === "string" ? email : "", new Date()))) {
        throw new APIError("FORBIDDEN", {
          code: "INVITATION_REQUIRED",
          message: "招待されたメールアドレスだけがアカウントを作れます",
        });
      }
    }),
  },
  plugins: [
    // 招待の有効期限は既定（48時間）。変えるときは invitationExpiresIn（秒）を指定する（bootstrap 1.6）
    organization(),
    // Server Action から Cookie を設定するため最後に置く
    nextCookies(),
  ],
});
