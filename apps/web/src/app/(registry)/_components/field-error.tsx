// 欄の下に出す理由（docs/designdoc/registration.md の「API」の fieldErrors）。
// 入力欄の aria-describedby に `id` を渡すと、読み上げで欄と理由がつながる。

export function FieldError({ id, message }: { id?: string; message?: string | null }) {
  if (!message) return null;
  return (
    <p id={id} role="alert" className="mt-1 text-sm text-destructive">
      {message}
    </p>
  );
}
