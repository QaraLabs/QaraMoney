import { describe, expect, it } from "vite-plus/test";

import {
  convert,
  CurrencyMismatchError,
  formatMoney,
  formatMoneyParts,
  fromUnits,
  money,
  parseAmount,
  sumConverted,
  sumMoney,
  toDecimalString,
  toUnits,
  transactionKind,
  transactionLegs,
  UnknownInstrumentError,
  type Rate,
} from "./money";

const USD = 1;
const RUB = 2;
const KZT = 10543;
const USDT = 90001;
const rates = new Map<number, Rate>([
  [USD, { id: USD, rate: 80.5, changed: 2000 }],
  [RUB, { id: RUB, rate: 1, changed: 10 }],
  [KZT, { id: KZT, rate: 0.1612, changed: 1000 }],
  [USDT, { id: USDT, rate: 80.3, changed: 3000 }],
]);
const NBSP = " ";

describe("units", () => {
  it("parses ZenMoney amounts exactly through the decimal string and sums as integers", () => {
    expect(toUnits(12450.5)).toBe(124505000);
    expect(toUnits(23456.78)).toBe(234567800);
    expect(toUnits(0.0001)).toBe(1);
    expect(toUnits(-350000)).toBe(-3500000000);
    expect(toUnits(1e-7)).toBe(0);
    // 0.1 + 0.2 !== 0.3 in floats
    expect(sumMoney(KZT, [money(0.1, KZT), money(0.2, KZT)])).toEqual(money(0.3, KZT));
    expect(fromUnits(toUnits(6041.67))).toBe(6041.67);
    expect(toDecimalString(-124505001)).toBe("-12450.5001");
    expect(toDecimalString(0)).toBe("0");
  });

  it("parses user input with either decimal separator and grouping", () => {
    expect(parseAmount("1 234,56")).toBe(toUnits(1234.56));
    expect(parseAmount("1,234.56")).toBe(toUnits(1234.56));
    expect(parseAmount("1.234,56")).toBe(toUnits(1234.56));
    expect(parseAmount("1,234,567")).toBe(toUnits(1234567));
    expect(parseAmount("12,5")).toBe(toUnits(12.5));
    expect(parseAmount("−7")).toBe(toUnits(7));
    expect(parseAmount("0.00001")).toBeNull();
    expect(parseAmount("abc")).toBeNull();
    expect(parseAmount("")).toBeNull();
  });
});

describe("sums and conversion", () => {
  it("refuses to sum amounts of different instruments", () => {
    expect(() => sumMoney(KZT, [money(1, KZT), money(1, USD)])).toThrow(CurrencyMismatchError);
    expect(sumMoney(USD, [])).toEqual({ units: 0, instrument: USD });
  });

  it("converts through RUB prices with one rounding and reports the rate and its date", () => {
    // 18.99 USD -> KZT: 18.99 * 80.5 / 0.1612
    const converted = convert(money(18.99, USD), KZT, rates);
    expect(converted.money).toEqual({ units: 94832196, instrument: KZT });
    expect(converted.source).toEqual(money(18.99, USD));
    expect(converted.rate).toBeCloseTo(80.5 / 0.1612, 9);
    // the older of the two rates
    expect(converted.rateDate).toBe(1000);
    // RUB's price is fixed at 1, so its row's age does not date the rate
    expect(convert(money(1, USD), RUB, rates).rateDate).toBe(2000);
    expect(convert(money(5, KZT), KZT, rates)).toEqual({
      money: money(5, KZT),
      source: money(5, KZT),
      rate: 1,
      rateDate: null,
    });
    expect(() => convert(money(1, 999), KZT, rates)).toThrow(UnknownInstrumentError);
  });

  it("sums converted amounts as integers in the target instrument", () => {
    const total = sumConverted(KZT, [money(18.99, USD), money(1000, KZT)], rates);
    expect(total).toEqual({ units: 94832196 + toUnits(1000), instrument: KZT });
  });
});

describe("formatting", () => {
  it("puts the narrow symbol after the number in every locale, with a space for thousands", () => {
    expect(formatMoney(money(26320, KZT), { shortTitle: "KZT" }, "ru")).toBe(
      `26${NBSP}320,00${NBSP}₸`,
    );
    expect(formatMoney(money(26320, KZT), { shortTitle: "KZT" }, "en")).toBe(
      `26${NBSP}320.00${NBSP}₸`,
    );
    expect(formatMoney(money(1234.5, USD), { shortTitle: "USD" }, "en")).toBe(
      `1${NBSP}234.50${NBSP}$`,
    );
    expect(formatMoney(money(1234.5, USD), { shortTitle: "USD" }, "ru")).toBe(
      `1${NBSP}234,50${NBSP}$`,
    );
  });

  it("uses U+2212 for negatives and + only when asked", () => {
    expect(formatMoney(money(-2, USD), { shortTitle: "USD" }, "en")).toBe(`−2.00${NBSP}$`);
    expect(formatMoney(money(2, USD), { shortTitle: "USD" }, "en")).toBe(`2.00${NBSP}$`);
    expect(formatMoney(money(2, USD), { shortTitle: "USD" }, "en", { sign: "always" })).toBe(
      `+2.00${NBSP}$`,
    );
    expect(formatMoney(money(0, USD), { shortTitle: "USD" }, "en", { sign: "always" })).toBe(
      `0.00${NBSP}$`,
    );
  });

  it("shows codes Intl does not know after the number", () => {
    expect(formatMoney(money(61.4, USDT), { shortTitle: "USDT" }, "ru")).toBe(`61,40${NBSP}USDT`);
    expect(formatMoney(money(-2, USDT), { shortTitle: "USDT" }, "en")).toBe(`−2.00${NBSP}USDT`);
  });

  it("rounds half away from zero in integers, never through a float", () => {
    // 1.005 is 1.00499999... as a float
    expect(formatMoney(money(1.005, USD), { shortTitle: "USD" }, "en")).toBe(`1.01${NBSP}$`);
    expect(formatMoney(money(-1234.565, KZT), { shortTitle: "KZT" }, "ru")).toBe(
      `−1${NBSP}234,57${NBSP}₸`,
    );
  });

  it("splits parts so minor units can be dimmed, and hides them for whole amounts above 10 000", () => {
    expect(formatMoneyParts(money(26320.5, KZT), { shortTitle: "KZT" }, "ru")).toEqual({
      sign: "",
      integer: `26${NBSP}320`,
      fraction: ",50",
      suffix: `${NBSP}₸`,
    });
    expect(
      formatMoneyParts(money(-61.4, USD), { shortTitle: "USD" }, "en", { hideWholeMinor: true }),
    ).toEqual({ sign: "−", integer: "61", fraction: ".40", suffix: `${NBSP}$` });
    const whole = { hideWholeMinor: true };
    expect(formatMoney(money(26320, KZT), { shortTitle: "KZT" }, "ru", whole)).toBe(
      `26${NBSP}320${NBSP}₸`,
    );
    expect(formatMoney(money(10000, KZT), { shortTitle: "KZT" }, "ru", whole)).toBe(
      `10${NBSP}000,00${NBSP}₸`,
    );
    expect(formatMoney(money(26320.5, KZT), { shortTitle: "KZT" }, "ru", whole)).toBe(
      `26${NBSP}320,50${NBSP}₸`,
    );
  });
});

describe("classification", () => {
  const accounts = new Map([
    ["card", { type: "ccard" }],
    ["usd", { type: "ccard" }],
    ["debt", { type: "debt" }],
  ]);
  const legs = (
    incomeAccount: string,
    outcomeAccount: string,
    income: number,
    outcome: number,
    incomeInstrument = KZT,
  ) => ({
    incomeAccount,
    outcomeAccount,
    income,
    outcome,
    incomeInstrument,
    outcomeInstrument: KZT,
  });

  it("tells income, expense, transfer and debt apart by shape", () => {
    expect(transactionKind(legs("card", "card", 0, 100), accounts)).toBe("expense");
    expect(transactionKind(legs("card", "card", 100, 0), accounts)).toBe("income");
    // a transfer is never income or expense, also across currencies
    expect(transactionKind(legs("usd", "card", 100, 49500, USD), accounts)).toBe("transfer");
    expect(transactionKind(legs("debt", "card", 100, 100), accounts)).toBe("debt");
    expect(transactionKind(legs("card", "debt", 100, 100), accounts)).toBe("debt");
  });

  it("gives both legs of a cross-currency transfer with their own instruments", () => {
    expect(transactionLegs(legs("usd", "card", 61.4, 27750, USDT))).toEqual({
      outcome: money(27750, KZT),
      income: money(61.4, USDT),
    });
  });
});
