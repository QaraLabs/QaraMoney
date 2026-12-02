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

import { IconChip } from "#/components/icon-chip.tsx";

// A neutral glyph by account type, on the 32px chip of a compact row. Bank logos are ZenMoney's
// artwork and not ours to ship, so an account is drawn by what it is: cash, a card, a bank
// account, a deposit, a loan, a wallet.

const glyphs: Record<string, Icon> = {
  cash: MoneyIcon,
  ccard: CreditCardIcon,
  checking: BankIcon,
  deposit: PiggyBankIcon,
  loan: HandCoinsIcon,
  debt: UserIcon,
  emoney: WalletIcon,
};

function AccountGlyph({ type, savings = false }: { type: string; savings?: boolean }) {
  const Glyph = savings ? PiggyBankIcon : (glyphs[type] ?? WalletIcon);
  return (
    <IconChip size="sm">
      <Glyph />
    </IconChip>
  );
}

export { AccountGlyph };
