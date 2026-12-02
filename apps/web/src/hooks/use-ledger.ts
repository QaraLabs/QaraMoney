import { useMemo } from "react";

import type { CurrencyInfo, InstrumentId } from "#/lib/money.ts";
import { useAccounts, type Account } from "#/shared/api/zenmoney/accounts.ts";
import { useInstruments, type Instrument } from "#/shared/api/zenmoney/instruments.ts";
import { useMerchants, type Merchant } from "#/shared/api/zenmoney/merchants.ts";
import { useSyncStatus, type SyncError } from "#/shared/api/zenmoney/sync.ts";
import { useTags, type Tag } from "#/shared/api/zenmoney/tags.ts";
import { useUser, type User } from "#/shared/api/zenmoney/user.ts";

// The reference data every screen reads together: the user's main currency, the instruments (rates and symbols),
// accounts, categories and payees, with lookups by id. One hook so each region has one loading and one error state.

export interface Ledger {
  readonly user: User;
  /** The main currency: totals are converted into it. */
  readonly currency: InstrumentId;
  readonly instruments: ReadonlyMap<InstrumentId, Instrument>;
  /** Open accounts, the ones the panel and pickers show. */
  readonly accounts: readonly Account[];
  /** Every account, archived too, for the names on old transactions. */
  readonly accountsById: ReadonlyMap<string, Account>;
  readonly tags: readonly Tag[];
  readonly tagsById: ReadonlyMap<string, Tag>;
  readonly merchants: readonly Merchant[];
  readonly merchantsById: ReadonlyMap<string, Merchant>;
  /** Symbol and code of an instrument, for `Amount`. */
  readonly currencyOf: (instrument: InstrumentId) => CurrencyInfo;
}

export type LedgerState =
  | { readonly status: "pending"; readonly ledger?: undefined; readonly error?: undefined }
  /** Nothing published yet and the sync that would publish it failed. */
  | { readonly status: "error"; readonly ledger?: undefined; readonly error: SyncError }
  | { readonly status: "ready"; readonly ledger: Ledger; readonly error?: undefined };

const UNKNOWN_CURRENCY: CurrencyInfo = { shortTitle: "¤" };

export function useLedger(): LedgerState {
  const user = useUser().data;
  const instruments = useInstruments().data;
  const allAccounts = useAccounts({ archived: true }).data;
  const tags = useTags().data;
  const merchants = useMerchants().data;
  const { error } = useSyncStatus();

  const ledger = useMemo((): Ledger | undefined => {
    if (!user || !instruments || !allAccounts || !tags || !merchants) return undefined;
    return {
      user,
      currency: user.currency,
      instruments,
      accounts: allAccounts.filter((a) => !a.archive),
      accountsById: new Map(allAccounts.map((a) => [a.id, a])),
      tags,
      tagsById: new Map(tags.map((t) => [t.id, t])),
      merchants,
      merchantsById: new Map(merchants.map((m) => [m.id, m])),
      currencyOf: (id) => instruments.get(id) ?? UNKNOWN_CURRENCY,
    };
  }, [user, instruments, allAccounts, tags, merchants]);

  if (ledger) return { status: "ready", ledger };
  if (error) return { status: "error", error };
  return { status: "pending" };
}
