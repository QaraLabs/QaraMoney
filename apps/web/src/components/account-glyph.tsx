import {
  BanknoteIcon,
  CreditCardIcon,
  HandCoinsIcon,
  LandmarkIcon,
  PiggyBankIcon,
  UserIcon,
  WalletIcon,
} from "lucide-react";

import { IconChip } from "#/components/icon-chip.tsx";

// A neutral glyph by account type. Bank logos are ZenMoney's artwork and not ours to ship, so an
// account is drawn by what it is: cash, a card, a bank account, a deposit, a loan, a wallet.

const glyphs: Record<string, typeof WalletIcon> = {
  cash: BanknoteIcon,
  ccard: CreditCardIcon,
  checking: LandmarkIcon,
  deposit: PiggyBankIcon,
  loan: HandCoinsIcon,
  debt: UserIcon,
  emoney: WalletIcon,
};

function AccountGlyph({ type, savings = false }: { type: string; savings?: boolean }) {
  const Glyph = savings ? PiggyBankIcon : (glyphs[type] ?? WalletIcon);
  return (
    <IconChip>
      <Glyph />
    </IconChip>
  );
}

export { AccountGlyph };
