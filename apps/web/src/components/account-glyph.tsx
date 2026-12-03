import {
  BankIcon,
  CreditCardIcon,
  HandCoinsIcon,
  MoneyIcon,
  PiggyBankIcon,
  UserIcon,
  WalletIcon,
  type Icon,
} from "@phosphor-icons/react";
import { useState } from "react";

import { IconChip } from "#/components/icon-chip.tsx";
import { bankLogoUrl } from "#/lib/bank-logo.ts";

// The 32px chip of a compact account row. An account at a bank ZenMoney has a logo for shows that
// logo (ZenMoney's artwork, NOTICE.md), round and filling the chip; cash never does. Any other
// account, or a logo that fails to load, is drawn by what it is: cash, a card, a bank account, a
// deposit, a loan, a wallet. The chip is decorative: the row's text names the account.

const glyphs: Record<string, Icon> = {
  cash: MoneyIcon,
  ccard: CreditCardIcon,
  checking: BankIcon,
  deposit: PiggyBankIcon,
  loan: HandCoinsIcon,
  debt: UserIcon,
  emoney: WalletIcon,
};

function AccountGlyph({
  type,
  company = null,
  savings = false,
  tone,
}: {
  type: string;
  /** The account's ZenMoney company (bank) id, which picks its logo. */
  company?: number | null;
  savings?: boolean;
  /** `savings`: the savings tint with a gold glyph, as the collapsed panel marks its savings. */
  tone?: "savings";
}) {
  // Cash is money in hand, whatever bank ZenMoney has on file for it, so it keeps the cash glyph.
  const logo = type === "cash" ? undefined : bankLogoUrl(company);
  // The logo that failed to load, so a different logo for the same row is tried afresh.
  const [failed, setFailed] = useState<string>();
  if (logo !== undefined && logo !== failed) {
    // A logo keeps its own colours, so the chip drops the savings tint behind it. About half the
    // logos have no ground of their own and dark marks that would vanish on a dark chip, so every
    // logo sits on the light backing, which does not change with the theme.
    return (
      <IconChip size="sm" tone="logo">
        <img
          src={logo}
          alt=""
          width={32}
          height={32}
          loading="lazy"
          decoding="async"
          draggable={false}
          className="size-full rounded-full object-contain"
          onError={() => setFailed(logo)}
        />
      </IconChip>
    );
  }
  const Glyph = savings ? PiggyBankIcon : (glyphs[type] ?? WalletIcon);
  return (
    <IconChip size="sm" tone={tone}>
      <Glyph />
    </IconChip>
  );
}

export { AccountGlyph };
