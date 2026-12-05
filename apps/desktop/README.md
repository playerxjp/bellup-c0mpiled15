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

- `apps/desktop/release/` に dmg と zip（arm64・x64）ができる。
- 開く URL はビルド時の `BELLUP_URL` で決まる（origin だけ。localhost 以外は https）。配布用のビルドでは必須。
- Developer ID の署名・公証・自動更新はしない。Apple Silicon で起動できるように ad-hoc 署名だけ付ける。
  ダウンロードしたものを開くと Gatekeeper に止められるので、手元でビルドしたものを使う。
