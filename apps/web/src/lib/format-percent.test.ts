import { describe, expect, it } from "vite-plus/test";

import { formatChange, formatPercent } from "./format-percent.ts";

describe("formatPercent", () => {
  it("writes a negative share with the typographic minus in both languages", () => {
    expect(formatPercent(-0.24, "en")).toBe("−24%");
    expect(formatPercent(-0.24, "ru")).toBe("−24 %");
    expect(formatPercent(0.24, "en")).toBe("24%");
  });
});

describe("formatChange", () => {
  it("signs a change with + or the typographic minus", () => {
    expect(formatChange(0.04, "en")).toBe("+4%");
    expect(formatChange(-0.86, "en")).toBe("−86%");
    expect(formatChange(0.001, "en")).toBe("0%");
  });
});
