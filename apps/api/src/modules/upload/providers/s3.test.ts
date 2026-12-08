import { describe, expect, it } from "vitest";
import { contentDisposition } from "./s3";

describe("contentDisposition", () => {
  it("keeps the header safe for any file name", () => {
    expect(contentDisposition("inline", "catalogue.pdf")).toBe(`inline; filename="catalogue.pdf"; filename*=UTF-8''catalogue.pdf`);
    expect(contentDisposition("attachment", 'a"b\\c.pdf')).toBe(`attachment; filename="abc.pdf"; filename*=UTF-8''a%22b%5Cc.pdf`);
    expect(contentDisposition("inline", "كتالوج (1).pdf")).toMatch(/^inline; filename="[_ ]+\(1\)\.pdf"; filename\*=UTF-8''%D9%83.*%281%29\.pdf$/);
  });
});
