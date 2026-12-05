import "dotenv/config";
import { auth } from "../src/server/auth";
import { prisma } from "../src/server/db";

// 開発用 DB と PR 専用 DB にだけテストユーザーとチームを作る（bootstrap 1.6）。
// 何度実行しても重複しない。パスワードは環境変数から受け取り、リポジトリに書かない。
//
// - オーナー（SEED_USER_EMAIL）: サンプルチームのオーナー
// - メンバー（SEED_MEMBER_EMAIL）: サンプルチームのメンバーで、ほかのチームのオーナー
//   オーナーはほかのチームに所属しない（所属していないチームを開けないことの確認に使う）

const SAMPLE_ORG = { name: "サンプルチーム", slug: "sample-team" };
const OTHER_ORG = { name: "ほかのチーム", slug: "other-team" };

async function ensureUser(email: string, password: string, name: string) {
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) return existing;
  const result = await auth.api.signUpEmail({ body: { email, password, name } });
  console.log(`created user ${email}`);
  return prisma.user.findUniqueOrThrow({ where: { id: result.user.id } });
}

async function ensureOrganization(org: { name: string; slug: string }, ownerId: string) {
  const existing = await prisma.organization.findUnique({ where: { slug: org.slug } });
  if (existing) return existing;
  await auth.api.createOrganization({ body: { ...org, userId: ownerId } });
  console.log(`created organization ${org.slug}`);
  return prisma.organization.findUniqueOrThrow({ where: { slug: org.slug } });
}

async function ensureMember(organizationId: string, userId: string) {
  const existing = await prisma.member.findFirst({ where: { organizationId, userId } });
  if (existing) return;
  await auth.api.addMember({ body: { organizationId, userId, role: "member" } });
  console.log(`added member ${userId} to ${organizationId}`);
}

async function main() {
  if (process.env.VERCEL_ENV === "production") {
    throw new Error("seed must not run against staging or production");
  }
  const email = process.env.SEED_USER_EMAIL;
  const password = process.env.SEED_USER_PASSWORD;
  if (!email || !password) {
    throw new Error("SEED_USER_EMAIL and SEED_USER_PASSWORD are required");
  }
  const memberEmail = process.env.SEED_MEMBER_EMAIL || "member@example.com";

  const owner = await ensureUser(email, password, "サンプル オーナー");
  const member = await ensureUser(memberEmail, password, "サンプル メンバー");

  const sample = await ensureOrganization(SAMPLE_ORG, owner.id);
  await ensureMember(sample.id, member.id);
  await ensureOrganization(OTHER_ORG, member.id);
}

main()
  .then(() => prisma.$disconnect())
  .catch(async (error) => {
    console.error(error);
    await prisma.$disconnect();
    process.exit(1);
  });
