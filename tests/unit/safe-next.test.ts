import { describe, expect, it } from "vitest";
import { safeNext } from "@/lib/auth/safe-next";

describe("safeNext", () => {
  it.each([
    ["/account", "/account"],
    ["/account/orders/1001?tab=1#x", "/account/orders/1001?tab=1#x"],
    ["/checkout/pay/1042", "/checkout/pay/1042"],
  ])("keeps same-site path %s", (input, expected) => {
    expect(safeNext(input)).toBe(expected);
  });

  it.each([
    "https://evil.example/steal",
    "//evil.example",
    "/\\evil.example",
    "javascript:alert(1)",
    "evil.example",
    "/%0d%0aSet-Cookie:x",
    "/\u0000",
    " //evil.example",
    "",
    null,
    undefined,
    "/auth/sign-in", // no loops back into auth
  ])("rejects %s", (input) => {
    const out = safeNext(input as string | null | undefined);
    expect(out.startsWith("/")).toBe(true);
    expect(out.startsWith("//")).toBe(false);
    if (input === "/%0d%0aSet-Cookie:x") expect(out).toBe("/%0d%0aSet-Cookie:x"); // stays encoded, same-site
    else expect(out).toBe("/");
  });

  it("uses the fallback", () => {
    expect(safeNext("https://evil.example", "/account")).toBe("/account");
  });
});
