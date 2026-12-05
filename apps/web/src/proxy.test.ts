import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { config, proxy } from "./proxy";

function request(url: string, method = "GET") {
  return new NextRequest(new URL(url), { method });
}

describe("proxy（?lang= の隠し導線）", () => {
  it("?lang=en は Cookie bellup_lang=en を書き、?lang を除いた同じパス・ほかのクエリの URL に 307 で移す", () => {
    const response = proxy(request("https://app.example/clients?x=1&lang=en&y=2"));
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe("https://app.example/clients?x=1&y=2");
    const setCookie = response.headers.get("set-cookie") ?? "";
    expect(setCookie).toMatch(/^bellup_lang=en;/);
    expect(setCookie).toMatch(/Path=\//);
    expect(setCookie).toMatch(/Max-Age=31536000/);
    expect(setCookie).toMatch(/SameSite=lax/i);
    expect(setCookie).toMatch(/HttpOnly/);
    expect(setCookie).toMatch(/Secure/);
  });

  it("http では Secure を付けない", () => {
    const response = proxy(request("http://localhost:3000/login?lang=en"));
    expect(response.headers.get("location")).toBe("http://localhost:3000/login");
    expect(response.headers.get("set-cookie")).not.toMatch(/Secure/);
  });

  it("?lang=ja は Cookie を消し、?lang を除いた URL に 307 で移す", () => {
    const response = proxy(request("https://app.example/reply?lang=ja&next=%2Fa"));
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe("https://app.example/reply?next=%2Fa");
    const setCookie = response.headers.get("set-cookie") ?? "";
    expect(setCookie).toMatch(/^bellup_lang=;/);
    expect(setCookie).toMatch(/Path=\//);
    expect(setCookie).toMatch(/Expires=Thu, 01 Jan 1970|Max-Age=0/);
  });

  it("HEAD も GET と同じく扱う", () => {
    const response = proxy(request("https://app.example/?lang=en", "HEAD"));
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe("https://app.example/");
  });

  it.each(["fr", "EN", "", "en-US"])("ほかの値（%s）は何もしない", (value) => {
    const response = proxy(request(`https://app.example/login?lang=${value}`));
    expect(response.headers.get("location")).toBeNull();
    expect(response.headers.get("set-cookie")).toBeNull();
    expect(response.headers.get("x-middleware-next")).toBe("1");
  });

  it.each(["POST", "PUT", "DELETE"])("%s では何もしない", (method) => {
    const response = proxy(request("https://app.example/login?lang=en", method));
    expect(response.headers.get("location")).toBeNull();
    expect(response.headers.get("set-cookie")).toBeNull();
  });

  it("matcher は ?lang があるときだけで、api・_next/static・_next/image・favicon.ico を除く", () => {
    expect(config.matcher).toEqual([
      {
        source: "/((?!api|_next/static|_next/image|favicon.ico).*)",
        has: [{ type: "query", key: "lang" }],
      },
    ]);
  });
});
