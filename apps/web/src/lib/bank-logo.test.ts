import { describe, expect, it } from "vite-plus/test";

import { bankLogoUrl } from "./bank-logo";

describe("bankLogoUrl", () => {
  it("finds the logo named after a company id", () => {
    expect(bankLogoUrl(4624)).toMatch(/ic_bank_4624_54px.*\.svg/);
    expect(bankLogoUrl(15395)).toMatch(/ic_bank_15395_54px.*\.svg/);
  });

  it("has no logo for an unknown company or an account without one", () => {
    expect(bankLogoUrl(9001)).toBeUndefined();
    expect(bankLogoUrl(null)).toBeUndefined();
  });
});
