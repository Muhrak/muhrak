import { describe, expect, it } from "vitest";
import { distributorListSchema, sellerProfileInputSchema } from "./seller";

/** The Distributor list on the company profile (8 Dec 2026). */
describe("distributorListSchema", () => {
  const one = { name: "Muscat Hydraulics", country: "OM", city: "", phone: "", email: "", website: "" };

  it("takes a name and a country; blank contacts become null", () => {
    expect(distributorListSchema.parse([one])).toEqual([{ name: "Muscat Hydraulics", country: "OM", city: null, phone: null, email: null, website: null }]);
  });

  it("cleans the contacts: phone digits, email lower case, website https", () => {
    const [item] = distributorListSchema.parse([{ ...one, phone: "+968 9123-4567", email: " Sales@MH.om ", website: "mh.om" }]);
    expect(item).toMatchObject({ phone: "+96891234567", email: "sales@mh.om", website: "https://mh.om" });
  });

  it("allows a distributor outside the GCC", () => {
    expect(distributorListSchema.parse([{ ...one, country: "DE" }])[0]?.country).toBe("DE");
  });

  it("refuses bad input", () => {
    const bad = (patch: object) => distributorListSchema.safeParse([{ ...one, ...patch }]).success;
    expect(bad({ name: "" })).toBe(false);
    expect(bad({ name: "x".repeat(121) })).toBe(false);
    expect(bad({ name: "Line\u0007break" })).toBe(false);
    expect(bad({ country: "XX" })).toBe(false);
    expect(bad({ email: "not-an-email" })).toBe(false);
    expect(bad({ phone: "91234567" })).toBe(false);
    expect(bad({ website: "javascript:alert(1)" })).toBe(false);
    expect(bad({ website: "localhost" })).toBe(false);
  });

  it("refuses the same distributor twice and more than 30", () => {
    expect(distributorListSchema.safeParse([one, { ...one, name: "MUSCAT HYDRAULICS" }]).success).toBe(false);
    const many = Array.from({ length: 31 }, (_, index) => ({ ...one, name: `Distributor ${index}` }));
    expect(distributorListSchema.safeParse(many).success).toBe(false);
    expect(distributorListSchema.safeParse(many.slice(0, 30)).success).toBe(true);
  });

  it("is optional on the profile (an empty list)", () => {
    const profile = sellerProfileInputSchema.parse({ companyName: "Gulf Parts", country: "OM", city: "Muscat", phone: "+96891234567", vatRegistered: false });
    expect(profile.distributors).toEqual([]);
  });
});
