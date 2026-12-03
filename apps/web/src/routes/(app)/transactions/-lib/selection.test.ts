import { expect, it } from "vite-plus/test";

import { tickRows } from "./selection.ts";

const order = ["a", "b", "c", "d", "e"];
const sorted = (set: Set<string>) => [...set].sort();

it("ticks and unticks one row on a plain click", () => {
  expect(sorted(tickRows(new Set(), order, undefined, "b", false))).toEqual(["b"]);
  expect(sorted(tickRows(new Set(["b"]), order, "b", "b", false))).toEqual([]);
});

it("ticks every row from the anchor to the Shift-clicked one, either way up", () => {
  expect(sorted(tickRows(new Set(["b"]), order, "b", "d", true))).toEqual(["b", "c", "d"]);
  expect(sorted(tickRows(new Set(["d"]), order, "d", "a", true))).toEqual(["a", "b", "c", "d"]);
});

it("unticks the range when the anchor was unticked", () => {
  const ticked = new Set(["a", "c", "d"]);
  expect(sorted(tickRows(ticked, order, "b", "d", true))).toEqual(["a"]);
});

it("ticks the one row when the anchor is gone from the list", () => {
  expect(sorted(tickRows(new Set(), order, "z", "c", true))).toEqual(["c"]);
  expect(sorted(tickRows(new Set(), order, undefined, "c", true))).toEqual(["c"]);
});
