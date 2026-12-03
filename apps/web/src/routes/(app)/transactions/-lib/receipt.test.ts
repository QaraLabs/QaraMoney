import { describe, expect, it } from "vite-plus/test";

import { toUnits } from "#/lib/money.ts";

import { parseReceipt } from "./receipt";

describe("receipt QR", () => {
  it("reads a Kazakh operator link", () => {
    const code =
      "https://consumer.wofd.kz/?i=1467537925976&f=620504504203&s=4240.00&t=20261103T200341";
    expect(parseReceipt(code)).toEqual({
      code,
      total: toUnits(4240),
      date: "2026-11-03",
      time: "20:03",
      url: code,
    });
  });

  it("reads a Russian query string, which has no page", () => {
    expect(
      parseReceipt(" t=20240101T1205&s=1234.56&fn=7380440700000000&i=123&fp=456&n=1 "),
    ).toMatchObject({ total: toUnits(1234.56), date: "2024-01-01", time: "12:05", url: null });
  });

  it("refuses a QR that is not a receipt", () => {
    expect(parseReceipt("https://example.com/menu")).toBeNull();
    expect(parseReceipt("hello")).toBeNull();
  });
});
