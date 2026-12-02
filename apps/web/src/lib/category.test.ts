import { expect, it } from "vite-plus/test";

import { tagColor } from "./category";

it("unpacks a ZenMoney ARGB colour", () => {
  expect(tagColor(0xff2e7d32)).toBe("rgb(46 125 50 / 1)");
  expect(tagColor(0x801565c0)).toBe("rgb(21 101 192 / 0.5)");
  expect(tagColor(0x1565c0)).toBe("rgb(21 101 192 / 1)");
  expect(tagColor(null)).toBeUndefined();
  expect(tagColor(-1)).toBeUndefined();
});
