import { parseAmount, type Units } from "#/lib/money.ts";

// A fiscal receipt's QR code, as ZenMoney keeps it in `transaction.qrCode`. Russian receipts
// encode a query string (`t=20240101T1200&s=1234.00&fn=…&i=…&fp=…&n=1`); Kazakh ones a link to
// the fiscal data operator's page (`https://consumer.wofd.kz/?i=…&f=…&s=4240.00&t=20261103T200341`).
// Both carry the total in `s` and the time in `t`, which is all a browser can read: the line
// items live behind the operators' and ZenMoney's APIs, which do not allow browser requests.

export interface Receipt {
  /** The QR text, kept verbatim. */
  readonly code: string;
  /** The receipt's total, in the currency of the country that issued it. */
  readonly total: Units | null;
  /** 'YYYY-MM-DD'. */
  readonly date: string | null;
  /** 'HH:MM'. */
  readonly time: string | null;
  /** The operator's page for this receipt, when the QR is a link. */
  readonly url: string | null;
}

const TIME = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})/;

/** What a scanned QR says about the receipt, or null when it is not a fiscal receipt's QR. */
export function parseReceipt(code: string): Receipt | null {
  const text = code.trim();
  let url: string | null = null;
  let params: URLSearchParams;
  if (/^https?:\/\//i.test(text)) {
    try {
      const parsed = new URL(text);
      url = parsed.href;
      params = parsed.searchParams;
    } catch {
      return null;
    }
  } else {
    params = new URLSearchParams(text);
  }

  const s = params.get("s");
  const t = params.get("t");
  // a receipt QR always names its total and its time; anything else is some other QR
  if (s === null || t === null) return null;
  const time = TIME.exec(t);
  const total = parseAmount(s);
  return {
    code: text,
    total: total !== null && total > 0 ? total : null,
    date: time ? `${time[1]}-${time[2]}-${time[3]}` : null,
    time: time ? `${time[4]}:${time[5]}` : null,
    url,
  };
}
