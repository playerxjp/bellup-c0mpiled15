import { describe, expect, it } from "vitest";
import { TOO_MANY_ATTEMPTS_MESSAGE } from "../login/messages";
import {
  ALREADY_REGISTERED_MESSAGE,
  JOIN_FAILED_MESSAGE,
  joinErrorMessage,
  SIGN_UP_FAILED_MESSAGE,
  signUpErrorMessage,
  UNUSABLE_INVITATION_MESSAGE,
} from "./messages";

describe("signUpErrorMessage", () => {
  it("INVITATION_REQUIRED（403）は「この招待は使えません」", () => {
    expect(signUpErrorMessage({ status: 403, code: "INVITATION_REQUIRED" })).toBe(
      "この招待は使えません。管理者にもう一度招待を頼んでください",
    );
    expect(UNUSABLE_INVITATION_MESSAGE).toBe("この招待は使えません。管理者にもう一度招待を頼んでください");
  });

  it.each(["USER_ALREADY_EXISTS", "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL"])("%s はすでに登録されている", (code) => {
    expect(signUpErrorMessage({ status: 422, code })).toBe(
      "このメールアドレスはすでに登録されています。ログインしてください",
    );
    expect(ALREADY_REGISTERED_MESSAGE).toBe("このメールアドレスはすでに登録されています。ログインしてください");
  });

  it("429 は /login と同じ「試行が多すぎます」", () => {
    expect(signUpErrorMessage({ status: 429 })).toBe(TOO_MANY_ATTEMPTS_MESSAGE);
    expect(TOO_MANY_ATTEMPTS_MESSAGE).toBe("試行が多すぎます。1 分ほど待ってからお試しください");
  });

  it.each([{ status: 500 }, { status: 403, code: "FORBIDDEN" }, { status: undefined }])(
    "ほかの失敗（%o）は時間をおいて試すよう案内する",
    (error) => {
      expect(signUpErrorMessage(error)).toBe(SIGN_UP_FAILED_MESSAGE);
    },
  );
});

describe("joinErrorMessage", () => {
  it("INVITATION_NOT_FOUND は「この招待は使えません」", () => {
    expect(joinErrorMessage({ status: 400, code: "INVITATION_NOT_FOUND" })).toBe(UNUSABLE_INVITATION_MESSAGE);
  });

  it("429 は試行が多すぎる", () => {
    expect(joinErrorMessage({ status: 429 })).toBe(TOO_MANY_ATTEMPTS_MESSAGE);
  });

  it("ほかの失敗は時間をおいて試すよう案内する", () => {
    expect(joinErrorMessage({ status: 500 })).toBe(JOIN_FAILED_MESSAGE);
  });
});
