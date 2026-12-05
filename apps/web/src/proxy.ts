import { type NextRequest, NextResponse } from "next/server";
import { LANG_COOKIE, parseLocale } from "./i18n/messages";

// 隠し導線の ?lang=en・?lang=ja を受ける（docs/designdoc/demo-english.md の「言語の決め方」、決めたこと 2・3）。
// en なら Cookie bellup_lang=en を書き、ja なら Cookie を消し、どちらも ?lang を除いた URL に 307 で移す。
// それ以外の値・GET と HEAD 以外のメソッドは何もしない。matcher で ?lang があるリクエストだけに絞る。

const ONE_YEAR_SECONDS = 60 * 60 * 24 * 365;

export function proxy(request: NextRequest) {
  if (request.method !== "GET" && request.method !== "HEAD") return NextResponse.next();
  const locale = parseLocale(request.nextUrl.searchParams.get("lang"));
  if (!locale) return NextResponse.next();

  const url = request.nextUrl.clone();
  url.searchParams.delete("lang");
  const response = NextResponse.redirect(url, 307);
  if (locale === "en") {
    response.cookies.set({
      name: LANG_COOKIE,
      value: "en",
      path: "/",
      maxAge: ONE_YEAR_SECONDS,
      sameSite: "lax",
      httpOnly: true,
      secure: url.protocol === "https:",
    });
  } else {
    response.cookies.delete({ name: LANG_COOKIE, path: "/" });
  }
  return response;
}

export const config = {
  matcher: [
    {
      source: "/((?!api|_next/static|_next/image|favicon.ico).*)",
      has: [{ type: "query", key: "lang" }],
    },
  ],
};
