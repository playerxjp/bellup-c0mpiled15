# 画面の土台（shadcn/ui と Tailwind CSS v4）

- Issue: #66
- 状態: 実装済み
- 実装: #70（見た目を Liquid Glass に沿って直したのは #95）

## 背景と目的

Web アプリ（デスクトップアプリが開く `/reply` を含む）は、インラインの `style` で最低限の見た目しかなかった。これから作る登録画面（#50〜#52）・仮の返信（#54〜#56）・参考資料（#58〜#61）が同じ部品と同じ見た目を使えるように、shadcn/ui を土台にした部品とテーマをそろえる。依頼者の指示「shadcn を参考にしてデザインをモダンにして欲しい」による仮決めで、人のレビューで変わったらこのメモも直す。

## 採用した方法と理由

- **Tailwind CSS v4 を PostCSS で読み込む。** `apps/web/postcss.config.mjs` に `@tailwindcss/postcss` を置き、`src/app/globals.css` の先頭で `@import "tailwindcss"` する。Next.js の `docs/app/getting-started/css.md` は Turbopack 向けに `@tailwindcss/turbopack` と `next.config` の `turbopack.rules` も挙げているが、`next.config.ts` を変えずに済み、Turbopack も PostCSS の設定を読む（`docs/app/api-reference/turbopack.md`）ので PostCSS にした。
- **shadcn/ui は Manual Installation の形で入れる。** スタイルは `new-york`（Radix UI を使う v4 向けの部品）、ベースカラーは `neutral`。設定は `apps/web/components.json`、部品は `apps/web/src/components/ui/`。部品のソースは shadcn/ui のリポジトリ（`apps/v4/registry/new-york-v4/ui/*.tsx`）と同じで、別の部品を足すときも同じ場所から写すか `pnpm dlx shadcn@latest add <name>`（ネットワークが使えるとき）を使う。
- **`cn` は `cn` パッケージ。** 公式の手順どおり部品は `cn` パッケージから直接 import し、画面のコードは `@/lib/utils` の `cn` を使う。
- **`shadcn/tailwind.css` は読み込まない。** 公式の globals.css は `shadcn` パッケージ（CLI）の CSS を読み込むが、中身はアコーディオン・スクロールのフェードなどのカスタムバリアントとユーティリティで、今の部品はどれも使わない。CLI ごと依存に入れると約 180 個のパッケージが増えるので外した。それを使う部品を足すときに入れる。
- **ダークは OS の設定に従う。** 公式は `.dark` クラスと `next-themes` で切り替えるが、今回は切り替えのボタンを作らないので、ダークのトークンを `@media (prefers-color-scheme: dark)` の `:root` に置いた。Tailwind v4 の `dark:` は既定で同じメディアクエリを使うので、部品の `dark:` もそのまま効く。`color-scheme: light dark` でスクロールバーや `<select>` もそろえる。JS も Cookie も要らず、初回の表示がちらつかない。
- **フォントはシステムフォント。** `--font-sans` に `system-ui`・ヒラギノ・游ゴシック・メイリオ・Noto Sans JP を並べた。Web フォントは読み込まない（CSP と表示速度のため）。
- **Biome は CSS の Tailwind の記法を読む。** `biome.json` の `css.parser.tailwindDirectives` を有効にした。shadcn の部品も Biome の整形に合わせる（中身は変えない）。

## 画面

| 画面 | 構成 |
|---|---|
| 共通 | 上部に `SiteHeader`（`src/components/site-header.tsx`）。左にアプリ名（トップへのリンク）、右にログイン中のメールアドレスと「ログアウト」。本文は中央寄せのカード |
| `/login` | カードにフォーム。ヘッダーには利用者を出さない（本文がメールアドレスと「ログアウト」を出すので、二重に出さない） |
| `/reply` | 入力・相手と案件・参照したソース・返信案をそれぞれカードにする。幅 480px ほどのデスクトップアプリの窓でも横にはみ出さないよう、余白を小さくし、狭い幅ではヘッダーの「ログイン中のメールアドレス:」を読み上げだけにする |
| 登録（`(registry)`） | `SiteHeader` の `nav` に「クライアント」を置き、下段に「Fictional demo data」のバッジ |
| エラー・404・トップ | カードに見出しと操作 |

- ヘッダーはルートのレイアウトではなく、各ページ・レイアウトが置く。ログイン中の利用者を出すかどうかが画面で違い、セッションの取得をページの側に残すため。
- 削除の確認（`DeleteDialog`）は registration.md の決めどおり `<dialog>` のままにし、見た目だけを AlertDialog にそろえた。Radix の AlertDialog（`src/components/ui/alert-dialog.tsx`）は新しい画面で使える。
- 返信案の案件の選び直しは `NativeSelect`（`<select>` のまま）にし、E2E が使うラベルと `option` を変えない。

## Liquid Glass の見た目（#95）

デモ動画に向けて、機能・文言・画面の構成を変えずに、Apple の Liquid Glass（半透明の素材、背景のぼかし、縁の光、角丸）に沿った見た目にした。変更は `src/app/globals.css` のトークンと `src/components/ui/`（と共通の `SiteHeader`）に集め、画面のファイルは変えていない。新しい画面も同じ部品とトークンを使えば同じ見た目になる。

- **背景。** `body` に単色の `--background` と、淡い色の光（`--backdrop-1`〜`3` の radial-gradient）を重ねる。半透明の面からこの光が透けて見える。
- **半透明の面。** `--card`・`--popover`・`--secondary`・`--muted`・`--accent`・`--field`（入力欄）を半透明にし、対になる不透明の値（`--card-solid` など）を持つ。
- **ぼかしと光。** `glass`・`glass-sm` のユーティリティ（`@utility`）が `backdrop-filter: var(--glass-filter)` だけを受け持つ。面の縁の光は `border-glass-border` と `shadow-glass`・`shadow-control`・`shadow-prominent`（`--glass-shadow` などのトークン）。影は Tailwind の `shadow-*` に乗せているので、フォーカスの `ring` と重ねられる。
- **形。** `--radius` を 1rem にし、ボタンはカプセル（`rounded-full`）、カード・ダイアログは大きな角丸にした。押したときに少し縮める（`motion-safe` なので、動きを減らす設定では縮めない）。
- **色。** neutral から青みのある色にし、`--primary` は青。ダークの `--primary`・`--destructive` は明るい色に暗い文字（`--primary-foreground`・`--destructive-foreground`）にして、文字のコントラストを保つ。`Button`・`Badge` の destructive は `text-white` をやめて `text-destructive-foreground` を使う。
- **不透明に切り替える条件。** `@supports not (backdrop-filter)`・`prefers-reduced-transparency: reduce`・`prefers-contrast: more` のとき、半透明のトークンを `--*-solid` に差し替え、`--glass-filter` を none にする。`prefers-contrast: more` ではさらに背景の光を消し、縁を `--border-strong` で濃くする。
- **コントラスト。** 本文（`foreground`・`muted-foreground`）、リンク（`primary`）、理由（`destructive`）と、各ボタンの文字は、ライト・ダーク、半透明・不透明のすべてで 4.5:1 以上。半透明の面は、背景のいちばん濃い点（`--backdrop-*` の中心をそのまま）に重ねた色で計算した（sRGB で合成し、WCAG 2.2 の相対輝度で計算）。色を変えるときは同じ計算をやり直す。
- **ヘッダー。** `SiteHeader` は半透明のバーにした。スクロールで固定（sticky）はしない。本文の上に重なると操作の位置が変わり、E2E のクリックにも影響するため。
- **変えていないもの。** 削除の確認（`DeleteDialog`）は画面の側のクラス（`bg-background`）のままで、不透明の面になる。角丸はトークン（`--radius`）で大きくなる。
- **デスクトップアプリ。** 同じ Web の画面を開くので同じ見た目になる。ウィンドウの vibrancy などネイティブ側は対象外。

## 約束

- 新しい画面は `src/components/ui` の部品と Tailwind のクラスで描き、インラインの `style` を使わない。色は `bg-background`・`text-muted-foreground`・`text-destructive` などのトークンを使い、色の値を直接書かない（ダークでも読めるように）。
- E2E が使う `data-testid`・role・ラベルの文言・キーボード操作は、見た目の変更で変えない。`Alert` は `role="alert"` を持つので、利用者に知らせる理由にだけ使う。
- 部品のソースを直すときは、なぜ公式と違うかをコメントに書く。
- 面の色は半透明のトークン（`bg-card`・`bg-secondary`・`bg-field` など）を使い、ぼかしは `glass`・`glass-sm`、影は `shadow-glass` などで付ける。半透明の値を画面に直接書かない（不透明への切り替えが効かなくなる）。

## 検証と公開

| 受け入れ条件 | PR で確認する証拠 |
|---|---|
| Tailwind v4 と shadcn/ui の部品が入り、`cn` がある | `apps/web/src/components/ui/`・`src/lib/utils.ts`・`components.json`・`postcss.config.mjs`・`pnpm build` |
| 画面がインラインの `style` を使わない | `grep -rn "style={" apps/web/src` が 0 件 |
| ライトとダークの両方で読める | ライト・ダーク・小さな窓のスクリーンショット（シードの架空データだけ） |
| 既存の Vitest と E2E がそのまま通る | `pnpm verify`、ローカルの `pnpm e2e`、Preview の E2E |

切り戻しはこの PR を revert する（DB と処理は変えていない）。
