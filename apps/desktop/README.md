# apps/desktop

bellup のデスクトップアプリ（macOS）。Next.js の返信画面（`/reply`）を開く Electron の薄いシェルで、画面は持たない。
方針は [docs/designdoc/reply-draft.md](../../docs/designdoc/reply-draft.md) の「デスクトップアプリ」。

- ⌘⇧B（Windows は Ctrl+Shift+B）でウィンドウを前面に出し、画面に `window.bellup.onOpened` を知らせる
- `window.bellup`（`BellupBridge`、型は `apps/web/src/features/reply-draft/bridge.ts`）でクリップボードの読み書きと `hide()` を渡す
- メニューバーに「開く」「ログイン画面を開く」「終了」。ショートカットを登録できなければ、メニューの先頭とメニューバーの「!」で知らせる

## 開発

```sh
pnpm dev                    # 別のターミナルで Web を http://localhost:3000 に起動しておく
pnpm desktop:dev            # ビルドして Electron で開く（初回だけ Electron の本体を取得する）
```

Electron の本体はインストール時には取得せず、`electron .` を初めて実行したときに取得する（CI と Vercel のビルドでは取得しない）。

## 配布用のビルド（署名なし）

```sh
BELLUP_URL=https://<bellup の URL> pnpm desktop:dist:mac
```

- `apps/desktop/release/` に dmg と zip（arm64・x64）ができる。ファイル名は `bellup-<版>-<arm64|x64>.<dmg|zip>`。
- 開く URL はビルド時の `BELLUP_URL` で決まる（origin だけ。localhost 以外は https）。配布用のビルドでは必須。
- Developer ID の署名・公証・自動更新はしない。Apple Silicon で起動できるように ad-hoc 署名だけ付ける。
  ダウンロードしたものは初回に Gatekeeper に止められる（開き方は Web のダウンロードのページに書く）。

## 配布（CI）

`.github/workflows/desktop-release.yml` が macOS ランナーで dmg を作り、GitHub Releases に置く（[docs/designdoc/admin-console.md](../../docs/designdoc/admin-console.md) の「配布」「CI」）。

- **公開するには `package.json` の `version` を上げる PR をマージする。** `main` への push（`apps/desktop/**` かワークフローが変わったとき）で、タグ `desktop-v<版>` が無ければ dmg を作って Release を作る。タグがあれば「公開済み」とログに出して何もしない。版を上げずに同じタグを作り直さない（ダウンロード済みの人と中身が食い違うため）。
- **PR では作るだけ。** `apps/desktop/**` を変える PR で dmg を作り、Actions の成果物に 3 日残す。開く URL はダミーの `https://bellup.invalid`。
- **Release の中身**: タグ `desktop-v<版>`、アセット `bellup-<版>-arm64.dmg`・`bellup-<版>-x64.dmg`・`SHA256SUMS.txt`（zip は置かない）。GitHub の「Latest」にはしない。本文に開く URL・コミット SHA・ダウンロードのページ（`<BELLUP_URL>/download`）を書く。
- **開く URL（`BELLUP_URL`）** は GitHub の環境 `staging` の変数 `BELLUP_URL` から読む。`infra/github_environments.tf` が Terraform の変数 `staging_domain` から `https://<staging_domain>` を入れる。空なら公開のジョブは失敗するので、設定してから Actions の `desktop-release` を `workflow_dispatch` で再実行する。
- 手元でのビルドは上の「配布用のビルド」のまま。
