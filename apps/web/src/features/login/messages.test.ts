import { describe, expect, it } from "vitest";
import { signInErrorMessage } from "./messages";

describe("signInErrorMessage", () => {
  it("429 は試行が多すぎる", () => {
    expect(signInErrorMessage(429)).toBe("試行が多すぎます。1 分ほど待ってからお試しください");
  });

  it("401（誤ったパスワード）はメールアドレスかパスワードが違う", () => {
    expect(signInErrorMessage(401)).toBe("メールアドレスかパスワードが違います");
  });

  it("400（メールアドレスの形が違う）もメールアドレスかパスワードが違う", () => {
    expect(signInErrorMessage(400)).toBe("メールアドレスかパスワードが違います");
  });

  it.each([500, 503, undefined])("ほかの失敗（%s）は時間をおいて試すよう案内する", (status) => {
    expect(signInErrorMessage(status)).toBe("ログインできませんでした。時間をおいてもう一度お試しください");
  });
});
