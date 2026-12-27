import { describe, expect, it } from "vitest";
import { safePath } from "../lib/redirect";

describe("giriş sonrası yönlendirme", () => {
  it("site içi adresi korur", () => expect(safePath("/hesabim?sekme=1")).toBe("/hesabim?sekme=1"));
  it.each(["https://kotu.example", "//kotu.example", "/\\kotu.example", "javascript:alert(1)", undefined])(
    "%s yerine hesabım sayfasına gider",
    (v) => expect(safePath(v)).toBe("/hesabim"),
  );
});
