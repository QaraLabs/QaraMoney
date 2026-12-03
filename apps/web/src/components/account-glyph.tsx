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
import { cn } from "cn";
import { useState } from "react";

import { bankLogoUrl } from "#/lib/bank-logo.ts";

// What marks an account in a compact row, the strip and the pickers: in the 32px slot a chip
// takes, so rows line up whatever the account. An account at a bank ZenMoney has a logo for shows
// that logo (ZenMoney's artwork, NOTICE.md) bare, at its own shape (a shield, a badge, a round
// mark), 28px so shapes with a round ground of their own and bare ones weigh the same in a column;
// cash never does. Any other account, or a logo that fails to load, shows the glyph of what it is
// (cash, a card, a bank account, a deposit, a loan, a wallet), bare and in muted ink, as ZenMoney
// draws it; savings in the savings colour. It is decorative: the row's text names the account.

// Logos drawn in near-black with no ground of their own, which vanish on the dark surface: they
// take a fine light outline there (`--logo-halo`, nothing in the light theme). Logos in dark
// navy, grey or brown (15380, 15511, 15626, 15628, 15654, 15749, 4785) read as they are.
const darkLogos = new Set([15371, 15936, 5152]);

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
  className,
}: {
  type: string;
  /** The account's ZenMoney company (bank) id, which picks its logo. */
  company?: number | null;
  savings?: boolean;
  className?: string;
}) {
  // Cash is money in hand, whatever bank ZenMoney has on file for it, so it keeps the cash glyph.
  const logo = type === "cash" ? undefined : bankLogoUrl(company);
  // The logo that failed to load, so a different logo for the same row is tried afresh.
  const [failed, setFailed] = useState<string>();
  const Glyph = savings ? PiggyBankIcon : (glyphs[type] ?? WalletIcon);
  return (
    <span
      data-slot="account-glyph"
      aria-hidden
      className={cn(
        "flex size-chip-sm shrink-0 items-center justify-center",
        savings ? "text-savings" : "text-muted-foreground",
        className,
      )}
    >
      {logo !== undefined && logo !== failed ? (
        <img
          src={logo}
          alt=""
          width={28}
          height={28}
          loading="lazy"
          decoding="async"
          draggable={false}
          className={cn(
            "size-7 object-contain",
            company !== null &&
              darkLogos.has(company) &&
              "[filter:drop-shadow(0_0_0.5px_var(--logo-halo))_drop-shadow(0_0_0.5px_var(--logo-halo))]",
          )}
          onError={() => setFailed(logo)}
        />
      ) : (
        <Glyph className="size-6" />
      )}
    </span>
  );
}

export { AccountGlyph };
