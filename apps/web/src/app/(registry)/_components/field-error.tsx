// 欄の下に出す理由（docs/designdoc/registration.md の「API」の fieldErrors）。
// 入力欄の aria-describedby に `id` を渡すと、読み上げで欄と理由がつながる。

export function FieldError({ id, message }: { id?: string; message?: string | null }) {
  if (!message) return null;
  return (
    <p id={id} role="alert" style={{ color: "#b00020", margin: "0.25rem 0 0" }}>
      {message}
    </p>
  );
}
