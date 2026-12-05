import "dotenv/config";
import { randomUUID } from "node:crypto";
import { auth } from "../src/server/auth";
import { prisma } from "../src/server/db";

// 開発用 DB と PR 専用 DB にだけテストユーザーとチーム、返信案のサンプルデータを作る（bootstrap 1.6）。
// 何度実行しても重複しない（一意の列で upsert する）。パスワードは環境変数から受け取り、リポジトリに書かない。
// 返信案のデータは docs/designdoc/reply-draft.md と docs/designdoc/provisional-reply.md の「シード」の表のとおり。
// すべて架空のもの。

const SAMPLE_ORG = { name: "サンプルチーム", slug: "sample-team" };
/** シードのユーザーは所属しない組織。「他の組織のものは使われない」の確認に使う */
const OTHER_ORG = { name: "別のチーム", slug: "other-team" };

type SourceSeed = { kind: "internal_chat" | "contract" | "proposal"; name: string; body: string };
type ProjectSeed = { name: string; summary: string; sources: SourceSeed[] };
type ContactSeed = { name: string; title: string | null; email: string; projects: string[] };
type OrganizationSeed = { client: string; projects: ProjectSeed[]; contacts: ContactSeed[] };

const SAMPLE_TEAM_DATA: OrganizationSeed = {
  client: "B社",
  projects: [
    {
      name: "B社・パイロット導入",
      summary: "B社チームへの自社SaaSの試験導入",
      sources: [
        {
          kind: "internal_chat",
          name: "社内Slack・B社パイロット",
          body: [
            "山本: B社パイロットの環境準備、順調です。",
            "鈴木: ありがとうございます。日程を固めましょう。",
            "山本: 12/10は社内検証、12/14にB社へ提供予定。",
            "鈴木: 了解です。トレーニングの日程は提供後に調整します。",
          ].join("\n"),
        },
        {
          kind: "contract",
          name: "締結済み契約書・B社パイロット",
          body: [
            "第1条（目的）本契約は、B社チームへの自社SaaSの試験導入（以下「本パイロット」）の条件を定める。",
            "第2条（期間）本パイロットの期間は、提供開始日から3か月間とする。",
            "第3条（料金）本パイロットの料金は月額100,000円（税別）とする。",
            "第4条（支援）本パイロットには、初回トレーニング1回を含む。追加のトレーニングは別途見積もりとする。",
            "第5条（秘密保持）両当事者は、本パイロットで知り得た相手方の情報を第三者に開示しない。",
          ].join("\n"),
        },
      ],
    },
    {
      name: "B社・全社展開の検討",
      summary: "B社全社への自社SaaSの展開の検討",
      sources: [
        {
          kind: "proposal",
          name: "提案書・B社全社展開",
          body: [
            "B社全社への展開案。",
            "対象は全部門の約300名。",
            "パイロットの結果を踏まえ、部門ごとに段階的に展開する。",
            "料金は利用人数に応じた月額制とする。",
          ].join("\n"),
        },
      ],
    },
  ],
  contacts: [
    {
      name: "佐藤 一郎",
      title: "情報システム担当者",
      email: "sato@b-sha.example",
      projects: ["B社・パイロット導入"],
    },
    {
      name: "田中 花子",
      title: "経営企画",
      email: "tanaka@b-sha.example",
      projects: ["B社・パイロット導入", "B社・全社展開の検討"],
    },
  ],
};

/**
 * 仮の案件の例（docs/designdoc/provisional-reply.md の「シード」）。戸上さんは登録済みで案件 0 件の相手。
 * メールアドレスは src/features/reply-draft/provisional-examples.ts の英語版の返信対象と同じ。
 * 他の組織（other-team）には入れない
 */
const SAMPLE_TEAM_PROVISIONAL_DATA: OrganizationSeed = {
  client: "c0mpiled",
  projects: [],
  contacts: [{ name: "戸上", title: null, email: "togami@c0mpiled.example", projects: [] }],
};

const OTHER_TEAM_DATA: OrganizationSeed = {
  client: "B社",
  projects: [
    {
      name: "別チームの案件",
      summary: "別のチームが担当する案件",
      sources: [
        {
          kind: "internal_chat",
          name: "社内Slack・別チームの案件",
          body: "高橋: 別チームの案件は1月20日に提供予定です。",
        },
      ],
    },
  ],
  contacts: [
    {
      name: "佐藤 一郎",
      title: "情報システム担当者",
      email: "sato@b-sha.example",
      projects: ["別チームの案件"],
    },
  ],
};

/**
 * 英語のデモ用の組織（docs/designdoc/demo-english.md の「データ」）。日本語の B社の例と同じ構成で、
 * 専用のユーザー（DEMO_EN_USER）だけが所属する。シードのユーザーは所属しない
 */
const DEMO_EN_ORG = { name: "Demo Team", slug: "demo-en" };
/** demo-en の owner。パスワードはシードのユーザーと同じ SEED_USER_PASSWORD */
const DEMO_EN_USER = { email: "demo-en@example.com", name: "Demo Owner" };

const DEMO_EN_DATA: OrganizationSeed = {
  client: "Company B",
  projects: [
    {
      name: "Company B - Pilot rollout",
      summary: "Trial rollout of our SaaS for a team at Company B",
      sources: [
        {
          kind: "internal_chat",
          name: "Internal Slack - Company B pilot",
          body: [
            "Alex: Environment setup for the Company B pilot is on track.",
            "Sam: Thanks. Let's lock in the schedule.",
            "Alex: 12/10 is our internal QA. We deliver to Company B on 12/14.",
            "Sam: Got it. We'll schedule the training after delivery.",
          ].join("\n"),
        },
        {
          kind: "contract",
          name: "Signed contract - Company B pilot",
          body: [
            'Article 1 (Purpose) This agreement sets out the terms for the trial rollout of our SaaS to a team at Company B (the "Pilot").',
            "Article 2 (Term) The Pilot runs for three months from the service start date.",
            "Article 3 (Fees) The fee for the Pilot is JPY 100,000 per month (excluding tax).",
            "Article 4 (Support) The Pilot includes one initial training session. Additional training will be quoted separately.",
            "Article 5 (Confidentiality) Neither party will disclose the other party's information obtained through the Pilot to any third party.",
          ].join("\n"),
        },
      ],
    },
    {
      name: "Company B - Company-wide rollout",
      summary: "Evaluating a company-wide rollout of our SaaS at Company B",
      sources: [
        {
          kind: "proposal",
          name: "Proposal - Company B company-wide rollout",
          body: [
            "Rollout plan for all of Company B.",
            "Covers about 300 people across all departments.",
            "Roll out department by department based on the pilot results.",
            "Monthly pricing based on the number of users.",
          ].join("\n"),
        },
      ],
    },
  ],
  contacts: [
    {
      name: "Emily Carter",
      title: "IT Administrator",
      email: "emily.carter@company-b.example",
      projects: ["Company B - Pilot rollout"],
    },
    {
      name: "James Miller",
      title: "Corporate Planning",
      email: "james.miller@company-b.example",
      projects: ["Company B - Pilot rollout", "Company B - Company-wide rollout"],
    },
  ],
};

/** 英語のデモ用の仮の案件の例。メールアドレスは provisional-examples.ts の英語版の返信対象と同じ */
const DEMO_EN_PROVISIONAL_DATA: OrganizationSeed = {
  client: "c0mpiled",
  projects: [],
  contacts: [{ name: "Togami", title: null, email: "togami@c0mpiled.example", projects: [] }],
};

async function seedReplyDraftData(organizationId: string, data: OrganizationSeed) {
  const client = await prisma.client.upsert({
    where: { organizationId_name: { organizationId, name: data.client } },
    create: { organizationId, name: data.client },
    update: {},
  });

  const projectIds = new Map<string, string>();
  for (const projectSeed of data.projects) {
    const project = await prisma.project.upsert({
      where: { clientId_name: { clientId: client.id, name: projectSeed.name } },
      create: { organizationId, clientId: client.id, name: projectSeed.name, summary: projectSeed.summary },
      update: { summary: projectSeed.summary },
    });
    projectIds.set(projectSeed.name, project.id);

    for (const source of projectSeed.sources) {
      await prisma.source.upsert({
        where: { projectId_name: { projectId: project.id, name: source.name } },
        create: { organizationId, projectId: project.id, kind: source.kind, name: source.name, body: source.body },
        update: { kind: source.kind, body: source.body },
      });
    }
  }

  for (const contactSeed of data.contacts) {
    const email = contactSeed.email.toLowerCase();
    const contact = await prisma.contact.upsert({
      where: { organizationId_email: { organizationId, email } },
      create: { organizationId, clientId: client.id, name: contactSeed.name, title: contactSeed.title, email },
      update: { clientId: client.id, name: contactSeed.name, title: contactSeed.title },
    });

    for (const projectName of contactSeed.projects) {
      const projectId = projectIds.get(projectName);
      if (!projectId) throw new Error(`unknown project in seed: ${projectName}`);
      await prisma.projectContact.upsert({
        where: { projectId_contactId: { projectId, contactId: contact.id } },
        create: { projectId, contactId: contact.id },
        update: {},
      });
    }
  }
}

/** サンプルチームの member。パスワードは owner と同じ SEED_USER_PASSWORD */
const SEED_MEMBER = { email: "member@example.com", name: "サンプル メンバー" };

/**
 * メールアドレスとパスワードでログインできるユーザーを作る。すでにあれば作り直さない。
 * 招待のないアカウント作成を止めるフック（src/server/auth/index.ts）は auth.api.signUpEmail にも効くので、
 * Better Auth の sign-up と同じく internalAdapter でユーザーと credential のアカウントを作る
 * （docs/designdoc/admin-console.md の「招待のないアカウント作成を止める」）。
 */
async function ensureCredentialUser(input: { email: string; password: string; name: string }) {
  const email = input.email.trim().toLowerCase();
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) return existing;

  const ctx = await auth.$context;
  const hash = await ctx.password.hash(input.password);
  const created = await ctx.internalAdapter.createUser(
    { email, name: input.name, emailVerified: false },
    { method: "email-password" },
  );
  await ctx.internalAdapter.linkAccount({
    userId: created.id,
    providerId: "credential",
    accountId: created.id,
    password: hash,
  });
  console.log(`created user ${email}`);
  return prisma.user.findUniqueOrThrow({ where: { id: created.id } });
}

/** 組織に所属させる。すでに所属していれば役割も変えない */
async function ensureMember(input: { organizationId: string; userId: string; role: "owner" | "admin" | "member" }) {
  const existing = await prisma.member.findFirst({
    where: { organizationId: input.organizationId, userId: input.userId },
  });
  if (existing) return existing;
  const member = await prisma.member.create({ data: { id: randomUUID(), ...input, createdAt: new Date() } });
  console.log(`added ${input.role} to organization`);
  return member;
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

  const user = await ensureCredentialUser({ email, password, name: "サンプル オーナー" });
  const memberUser = await ensureCredentialUser({ ...SEED_MEMBER, password });

  let org = await prisma.organization.findUnique({ where: { slug: SAMPLE_ORG.slug } });
  if (!org) {
    await auth.api.createOrganization({ body: { ...SAMPLE_ORG, userId: user.id } });
    org = await prisma.organization.findUniqueOrThrow({ where: { slug: SAMPLE_ORG.slug } });
    console.log(`created organization ${SAMPLE_ORG.slug}`);
  }

  // メンバーを作らないので、Better Auth の createOrganization（作成者を owner にする）は使わない
  const otherOrg = await prisma.organization.upsert({
    where: { slug: OTHER_ORG.slug },
    create: { id: randomUUID(), ...OTHER_ORG, createdAt: new Date() },
    update: {},
  });

  // 役割の確認用の member（docs/designdoc/admin-console.md の「シード」）
  await ensureMember({ organizationId: org.id, userId: memberUser.id, role: "member" });

  await seedReplyDraftData(org.id, SAMPLE_TEAM_DATA);
  await seedReplyDraftData(org.id, SAMPLE_TEAM_PROVISIONAL_DATA);
  await seedReplyDraftData(otherOrg.id, OTHER_TEAM_DATA);

  // 英語のデモ用（docs/designdoc/demo-english.md）。other-team と同じく createOrganization は使わず、
  // 専用のユーザーだけを owner にする
  const demoEnUser = await ensureCredentialUser({ ...DEMO_EN_USER, password });
  const demoEnOrg = await prisma.organization.upsert({
    where: { slug: DEMO_EN_ORG.slug },
    create: { id: randomUUID(), ...DEMO_EN_ORG, createdAt: new Date() },
    update: {},
  });
  await ensureMember({ organizationId: demoEnOrg.id, userId: demoEnUser.id, role: "owner" });
  await seedReplyDraftData(demoEnOrg.id, DEMO_EN_DATA);
  await seedReplyDraftData(demoEnOrg.id, DEMO_EN_PROVISIONAL_DATA);
  console.log("seeded reply draft sample data");
}

main()
  .then(() => prisma.$disconnect())
  .catch(async (error) => {
    console.error(error);
    await prisma.$disconnect();
    process.exit(1);
  });
