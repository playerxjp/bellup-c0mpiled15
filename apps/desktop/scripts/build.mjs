// main と preload を CommonJS の 1 ファイルずつに束ねる（sandbox の preload はローカルのモジュールを require できないため）。
// 開く URL はビルド時の BELLUP_URL。指定がなければ開発用の http://localhost:3000。
// `--release`（配布用のビルド）では BELLUP_URL を必須にする。
import { build } from "esbuild";
import { parseAppUrl } from "../src/config.ts";

const release = process.argv.includes("--release");
const url = process.env.BELLUP_URL ?? (release ? undefined : "http://localhost:3000");
if (!url) {
  console.error("配布用のビルドには BELLUP_URL（例 https://bellup.example.com）を指定してください");
  process.exit(1);
}

// 実行時と同じ規則で、ビルドの時点で確かめる
parseAppUrl(url);

const common = {
  bundle: true,
  platform: "node",
  format: "cjs",
  target: "node22",
  external: ["electron"],
  logLevel: "info",
  define: { __BELLUP_URL__: JSON.stringify(url) },
};

await Promise.all([
  build({ ...common, entryPoints: ["src/main.ts"], outfile: "dist/main.cjs" }),
  build({ ...common, entryPoints: ["src/preload.ts"], outfile: "dist/preload.cjs" }),
]);
console.log(`BELLUP_URL=${url}`);
