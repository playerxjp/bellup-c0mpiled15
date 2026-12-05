import path from "node:path";

// シードのユーザーのセッション（Cookie）の保存先。auth.setup.ts が E2E の最初に 1 回だけログインして書き、
// ログインが要る spec は test.use({ storageState: SEED_SESSION_FILE }) で使い回す。
// ログインの試行は IP ごとに 1 分 5 回まで（apps/web/src/server/auth/index.ts）で、最後の試行から 60 秒あくまで
// 数え直さないため、spec ごとにログインすると spec が増えるたびに上限を超える。
// セッションを含むので .gitignore で除外し、CI の成果物にも上げない（preview-checks.yml は png・webm だけを上げる）。
export const SEED_SESSION_FILE = path.join(__dirname, "../../playwright/.auth/seed-user.json");
