import { describe, expect, expectTypeOf, it } from "vitest";
import { DEFAULT_LOCALE, defineMessages, LANG_COOKIE, LOCALES, parseLocale, pickMessages } from "./messages";

describe("parseLocale", () => {
  it.each(["ja", "en"] as const)("%s を受ける", (value) => {
    expect(parseLocale(value)).toBe(value);
  });

  it.each(["", "fr", "EN", "en-US", " ja", "ja,en"])("それ以外（%j）は null", (value) => {
    expect(parseLocale(value)).toBeNull();
  });

  it("null・undefined は null", () => {
    expect(parseLocale(null)).toBeNull();
    expect(parseLocale(undefined)).toBeNull();
  });
});

describe("定数", () => {
  it("言語は ja と en、既定は ja、Cookie は bellup_lang", () => {
    expect(LOCALES).toEqual(["ja", "en"]);
    expect(DEFAULT_LOCALE).toBe("ja");
    expect(LANG_COOKIE).toBe("bellup_lang");
  });
});

describe("defineMessages", () => {
  const messages = defineMessages({
    ja: { title: "ログイン", greet: (name: string) => `${name} さん`, nested: { ok: "はい" } },
    en: { title: "Sign in", greet: (name: string) => `Hi ${name}`, nested: { ok: "Yes" } },
  });

  it("渡した辞書をそのまま返し、pickMessages で言語の辞書を選べる", () => {
    expect(pickMessages(messages, "ja").title).toBe("ログイン");
    expect(pickMessages(messages, "en").greet("Emily")).toBe("Hi Emily");
    expect(pickMessages(messages, "en").nested.ok).toBe("Yes");
  });

  it("en の型は ja の文字列を string に広げたもの", () => {
    expectTypeOf(messages.en.title).toEqualTypeOf<string>();
    expectTypeOf(messages.en.greet).toEqualTypeOf<(name: string) => string>();
    expectTypeOf(pickMessages(messages, "ja").title).toEqualTypeOf<string>();
  });

  it("en のキーの欠け・余計なキー・引数の違いは tsc で失敗する", () => {
    defineMessages({
      ja: { a: "あ", b: "い" },
      // @ts-expect-error en に b が欠けている
      en: { a: "A" },
    });
    defineMessages({
      ja: { a: "あ" },
      // @ts-expect-error en に ja にないキー c がある
      en: { a: "A", c: "C" },
    });
    defineMessages({
      ja: { nested: { a: "あ", b: "い" } },
      // @ts-expect-error 入れ子の en に b が欠けている
      en: { nested: { a: "A" } },
    });
    defineMessages({
      ja: { nested: { a: "あ" } },
      // @ts-expect-error 入れ子の en に ja にないキーがある
      en: { nested: { a: "A", c: "C" } },
    });
    defineMessages({
      ja: { greet: (name: string) => `${name} さん` },
      // @ts-expect-error 差し込む値の型が違う
      en: { greet: (count: number) => `${count}` },
    });
    defineMessages({
      ja: { title: "ログイン" },
      // @ts-expect-error 文字列の代わりに関数を書いている
      en: { title: () => "Sign in" },
    });
  });
});
