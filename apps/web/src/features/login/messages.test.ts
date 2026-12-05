import { describe, expect, it } from "vitest";
import { loginMessages, signInErrorKey } from "./messages";

describe("signInErrorKey（ステータスから理由のキー）", () => {
  it("429 は試行が多すぎる", () => {
    expect(signInErrorKey(429)).toBe("tooManyAttempts");
    expect(loginMessages.ja.errors[signInErrorKey(429)]).toBe("試行が多すぎます。1 分ほど待ってからお試しください");
    expect(loginMessages.en.errors[signInErrorKey(429)]).toBe(
      "Too many attempts. Please wait about a minute and try again",
    );
  });

  it("401（誤ったパスワード）はメールアドレスかパスワードが違う", () => {
    expect(signInErrorKey(401)).toBe("invalidCredentials");
    expect(loginMessages.ja.errors[signInErrorKey(401)]).toBe("メールアドレスかパスワードが違います");
    expect(loginMessages.en.errors[signInErrorKey(401)]).toBe("Incorrect email or password");
  });

  it("400（メールアドレスの形が違う）もメールアドレスかパスワードが違う", () => {
    expect(signInErrorKey(400)).toBe("invalidCredentials");
  });

  it.each([500, 503, undefined])("ほかの失敗（%s）は時間をおいて試すよう案内する", (status) => {
    expect(signInErrorKey(status)).toBe("unknown");
    expect(loginMessages.ja.errors[signInErrorKey(status)]).toBe(
      "ログインできませんでした。時間をおいてもう一度お試しください",
    );
  });
});
