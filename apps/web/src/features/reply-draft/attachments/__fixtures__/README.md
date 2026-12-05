# 参考資料の取り出しのテスト用ファイル

`extract.test.ts`（#58）と返信画面の E2E（#61）が使う小さな固定ファイル。10 MB や 50,000 文字のような大きいものはテストの中で作り、ここには置かない（docs/designdoc/reply-attachments.md の「検証と公開」）。

| ファイル | 中身 | 期待する結果 |
|---|---|---|
| `契約書.pdf` | 3 ページの PDF。各ページに B社の契約書（シードの「締結済み契約書・B社パイロット」）の条文を 1〜2 行。3 ページ目に「初回トレーニング1回を含む。」 | 本文と、3 件の `pageOffsets` |
| `cid-japanese.pdf` | 2 ページの PDF。日本語のフォントを埋め込まず、定義済みの CMap（`UniJIS-UCS2-H`、Adobe-Japan1）で書いたもの。`ToUnicode` もない（#97） | 本文と、2 件の `pageOffsets`（pdf.js に同梱の CMap で読む） |
| `no-text.pdf` | 線と四角だけを描いた 1 ページの PDF（文字の層のない、スキャンした PDF の代わり） | `unreadable` |
| `password.pdf` | `契約書.pdf` をパスワード（`secret`）で暗号化したもの | `unreadable` |
| `broken.pdf` | PDF のヘッダーと書きかけのオブジェクトだけ（本体と相互参照表がない） | `unreadable` |
| `提案書.docx` | 3 段落の .docx（シードの「提案書・B社全社展開」） | 段落を `\n\n` でつないだ本文 |
| `broken.docx` | zip だが `word/document.xml` がない | `unreadable` |
| `chat.txt` | UTF-8 の社内チャット（「12/10は社内検証、12/14にB社へ提供予定。」を含む 2 行） | 本文 |
| `chat-bom.txt` | `chat.txt` の先頭に BOM を付けたもの | `chat.txt` と同じ本文 |
| `shift_jis.txt` | `chat.txt` と同じ文を Shift_JIS で書いたもの | `unreadable` |
| `notes.md` | UTF-8 の Markdown | 本文 |

## 作り方

下のスクリプトをリポジトリの外に `make_fixtures.py` として保存し、Python 3（`reportlab`・`pypdf` を入れたもの）で、このディレクトリを出力先にして実行する。日本語のフォントは WenQuanYi Zen Hei（Debian・Ubuntu の `fonts-wqy-zenhei`）を使った。何度実行しても同じバイト列になる。

```sh
python3 make_fixtures.py . /usr/share/fonts/truetype/wqy/wqy-zenhei.ttc
```

- PDF は小さくするため、reportlab で日本語のフォントを埋め込んで書いたあと、フォントの本体（`FontFile2`）だけを外している。文字の取り出しに使う `ToUnicode` は残るので、pdf.js・pdftotext で本文を取り出せる（表示ではほかのフォントで代わりに描かれる）。
- .docx は Word で作らず、最小の 3 つの部品（`[Content_Types].xml`・`_rels/.rels`・`word/document.xml`）を zip にしている。

```python
import io
import sys
import zipfile
from pathlib import Path

from pypdf import PdfReader, PdfWriter
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas

out = Path(sys.argv[1])
font_path = sys.argv[2]


def pdf_bytes(pages):
    """1 ページを 1 行ずつ書いた PDF。日本語のフォントを埋め込んだあと、フォントの本体（FontFile2）を外す"""
    pdfmetrics.registerFont(TTFont("JP", font_path, subfontIndex=0))
    buffer = io.BytesIO()
    c = canvas.Canvas(buffer, invariant=1, pageCompression=1)
    for lines in pages:
        c.setFont("JP", 10)
        y = 800
        for line in lines:
            c.drawString(40, y, line)
            y -= 16
        c.showPage()
    c.save()
    writer = PdfWriter(clone_from=PdfReader(io.BytesIO(buffer.getvalue())))
    for page in writer.pages:
        for font in page["/Resources"]["/Font"].values():
            font = font.get_object()
            if "/FontDescriptor" in font:
                font["/FontDescriptor"].get_object().pop("/FontFile2", None)
    writer.compress_identical_objects(remove_duplicates=True, remove_unreferenced=True)
    result = io.BytesIO()
    writer.write(result)
    return result.getvalue()


contract = pdf_bytes([
    ["第1条（目的）本契約は、B社チームへの自社SaaSの試験導入（以下「本パイロット」）の条件を定める。"],
    ["第2条（期間）本パイロットの期間は、提供開始日から3か月間とする。", "第3条（料金）本パイロットの料金は月額100,000円（税別）とする。"],
    ["第4条（支援）本パイロットには、初回トレーニング1回を含む。追加のトレーニングは別途見積もりとする。"],
])
(out / "契約書.pdf").write_bytes(contract)

# 文字の層のない PDF（スキャンしたものの代わりに、線だけを描く）
buffer = io.BytesIO()
c = canvas.Canvas(buffer, invariant=1, pageCompression=1)
c.rect(40, 700, 200, 100)
c.line(40, 650, 240, 650)
c.showPage()
c.save()
(out / "no-text.pdf").write_bytes(buffer.getvalue())

# パスワード付き PDF（開くときにパスワードが要る）
writer = PdfWriter(clone_from=PdfReader(io.BytesIO(contract)))
writer.encrypt(user_password="secret", owner_password="owner", algorithm="RC4-128")
result = io.BytesIO()
writer.write(result)
(out / "password.pdf").write_bytes(result.getvalue())

# 壊れた PDF（ヘッダーだけで、本体と相互参照表がない）
(out / "broken.pdf").write_bytes(b"%PDF-1.7\n%broken\n1 0 obj\n<< /Type /Catalog\n")


def docx_bytes(parts):
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w", zipfile.ZIP_DEFLATED) as z:
        for name, text in parts.items():
            info = zipfile.ZipInfo(name, date_time=(2026, 1, 1, 0, 0, 0))
            info.compress_type = zipfile.ZIP_DEFLATED
            z.writestr(info, text)
    return buffer.getvalue()


content_types = (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
    '<Default Extension="xml" ContentType="application/xml"/>'
    '<Override PartName="/word/document.xml" '
    'ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>'
    "</Types>"
)
rels = (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
    '<Relationship Id="rId1" '
    'Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" '
    'Target="word/document.xml"/>'
    "</Relationships>"
)
paragraphs = [
    "提案書・B社全社展開",
    "対象は全部門の約300名。",
    "パイロットの結果を踏まえ、部門ごとに段階的に展開する。",
]
document = (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
    '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>'
    + "".join(f"<w:p><w:r><w:t>{p}</w:t></w:r></w:p>" for p in paragraphs)
    + "</w:body></w:document>"
)
(out / "提案書.docx").write_bytes(
    docx_bytes({"[Content_Types].xml": content_types, "_rels/.rels": rels, "word/document.xml": document})
)
# 壊れた .docx（zip だが word/document.xml がない）
(out / "broken.docx").write_bytes(docx_bytes({"[Content_Types].xml": content_types, "_rels/.rels": rels}))

chat = "山本: 12/10は社内検証、12/14にB社へ提供予定。\n鈴木: 了解です。\n"
(out / "chat.txt").write_bytes(chat.encode("utf-8"))
(out / "chat-bom.txt").write_bytes(b"\xef\xbb\xbf" + chat.encode("utf-8"))
(out / "shift_jis.txt").write_bytes(chat.encode("shift_jis"))
(out / "notes.md").write_bytes("# B社パイロット\n\n- 12/14にB社へ提供予定\n- 初回トレーニング1回を含む\n".encode("utf-8"))
```

### `cid-japanese.pdf`（#97）

フォントのファイルは要らない。reportlab の定義済みの日本語フォント（`HeiseiMin-W3`）は、フォントを埋め込まず、`ToUnicode` も書かない（ビューアーと pdf.js が定義済みの CMap で文字を決める）。下のスクリプトを `make_cid_fixture.py` として保存し、このディレクトリを出力先にして実行する。何度実行しても同じバイト列になる。

```sh
python3 make_cid_fixture.py .
```

```python
import sys
from pathlib import Path

from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.cidfonts import UnicodeCIDFont
from reportlab.pdfgen import canvas

out = Path(sys.argv[1])
pdfmetrics.registerFont(UnicodeCIDFont("HeiseiMin-W3"))
c = canvas.Canvas(str(out / "cid-japanese.pdf"), invariant=1, pageCompression=1)
for lines in [
    ["第1条（目的）本契約は、B社チームへの試験導入の条件を定める。"],
    ["第2条（期間）期間は、提供開始日から3か月間とする。", "第3条（料金）料金は月額100,000円（税別）とする。"],
]:
    c.setFont("HeiseiMin-W3", 10)
    y = 800
    for line in lines:
        c.drawString(40, y, line)
        y -= 16
    c.showPage()
c.save()
```
