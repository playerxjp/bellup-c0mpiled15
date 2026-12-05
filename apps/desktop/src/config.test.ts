import { describe, expect, it } from "vitest";
import { pageUrl, parseAppUrl } from "./config";

describe("parseAppUrl", () => {
  it.each([
    ["https://bellup.example.com", "https://bellup.example.com"],
    ["https://bellup.example.com/", "https://bellup.example.com"],
    ["http://localhost:3000", "http://localhost:3000"],
  ])("%s を受け付ける", (raw, origin) => {
    expect(parseAppUrl(raw).origin).toBe(origin);
  });

  it.each([
    "bellup.example.com",
    "http://bellup.example.com",
    "file:///Applications/bellup",
    "https://user:pass@bellup.example.com",
    "https://bellup.example.com/reply",
    "https://bellup.example.com/?a=1",
  ])("%s は受け付けない", (raw) => {
    expect(() => parseAppUrl(raw)).toThrow();
  });
});

describe("pageUrl", () => {
  it("origin にパスを付ける", () => {
    expect(pageUrl(parseAppUrl("https://bellup.example.com"), "/reply")).toBe("https://bellup.example.com/reply");
  });
});
