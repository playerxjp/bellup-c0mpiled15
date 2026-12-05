# bellup-c0mpiled15

TypeScript モノレポの Web サービス。設計と手順は [bootstrap.md](bootstrap.md) を参照。

## 初回セットアップ（Dev Container）

1. Docker を起動する。
2. リポジトリを clone し、VS Code で開く。
3. コマンドパレットから「Dev Containers: Reopen in Container」を実行する。
4. 準備（`scripts/bootstrap.sh`）が終わったら `pnpm dev` を実行し、http://localhost:3000 を開く。サンプルチームが表示されれば完了。

## ホストで直接開発する場合

[mise](https://mise.jdx.dev/getting-started.html) と Docker を入れてから、リポジトリのルートで次を実行する。

```sh
bash scripts/bootstrap.sh   # ツール導入、依存解決、Lefthook 登録、DB 準備とサンプルデータ投入
mise exec -- pnpm dev
```

5432 番ポートが使用中なら `POSTGRES_HOST_PORT=5433` を付けて実行し、`apps/web/.env` の接続先のポートも合わせる。

## コマンド

| コマンド | 内容 |
|---|---|
| `pnpm setup:dev` | 開発用 DB を用意し、generate・migrate deploy・seed を実行する（再実行しても重複しない） |
| `pnpm db:migrate` | スキーマの変更からマイグレーションを作る（開発用 DB のみ） |
| `pnpm dev` | 開発サーバーを起動する |
| `pnpm test` | 単体テスト（Vitest） |
| `pnpm verify` | generate → Biome → 型チェック → 単体テスト → ビルド |
| `pnpm e2e` | 起動済みのアプリに Playwright を実行する（`E2E_BASE_URL` で接続先を指定） |
