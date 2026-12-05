import path from "node:path";

// シードのユーザーのセッション（Cookie）の保存先。auth.setup.ts が E2E の最初に 1 回だけログインして書き、
// ログインが要る spec は test.use({ storageState: SEED_SESSION_FILE }) で使い回す。
// ログインの試行は IP ごとに 1 分 5 回まで（apps/web/src/server/auth/index.ts）で、最後の試行から 60 秒あくまで
// 数え直さないため、spec ごとにログインすると spec が増えるたびに上限を超える。
// セッションを含むので .gitignore で除外し、CI の成果物にも上げない（preview-checks.yml は png・webm だけを上げる）。

/** シードの owner（SEED_USER_EMAIL）のセッション */
export const SEED_SESSION_FILE = path.join(__dirname, "../../playwright/.auth/seed-user.json");

/** シードのサンプルチームの member（apps/web/prisma/seed.ts の SEED_MEMBER。パスワードは owner と同じ SEED_USER_PASSWORD） */
export const SEED_MEMBER_EMAIL = "member@example.com";

/**
 * シードの member のセッション。member で確かめる spec は test.use({ storageState: SEED_MEMBER_SESSION_FILE }) か
 * browser.newContext({ storageState: SEED_MEMBER_SESSION_FILE }) で使い、member で別にログインしない。
 */
export const SEED_MEMBER_SESSION_FILE = path.join(__dirname, "../../playwright/.auth/seed-member.json");
