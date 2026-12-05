import path from "node:path";

// seed したテストユーザー（apps/web/prisma/seed.ts）。パスワードは環境変数から受け取り、リポジトリに書かない。
export const seedPassword = process.env.SEED_USER_PASSWORD;

export const seedUsers = {
  owner: process.env.SEED_USER_EMAIL ?? "owner@example.com",
  member: process.env.SEED_MEMBER_EMAIL || "member@example.com",
} as const;

export type SeedUser = keyof typeof seedUsers;

/** auth.setup.ts がログインしたセッションの保存先。ログインの試行回数の上限（1 分 5 回）に触れないよう、1 回の実行で 1 人 1 回だけログインする */
export function storageStatePath(user: SeedUser) {
  return path.join(__dirname, ".auth", `${user}.json`);
}
