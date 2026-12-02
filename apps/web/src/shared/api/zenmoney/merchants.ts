// Payees ZenMoney knows by id.
import { useMutation } from "@tanstack/react-query";

import { deletionRow, type Collection } from "./replica";
import type { Merchant } from "./schema";
import { toRows, useCollection, useReplica } from "./session";

export type { Merchant };

const selectMerchants = (c: Collection<Merchant>) => c.list;

export function useMerchants() {
  return useCollection("merchant", selectMerchants);
}

export function useSaveMerchant() {
  const replica = useReplica();
  return useMutation({
    mutationFn: (rows: Merchant | readonly Merchant[]) =>
      replica().save({ merchant: toRows(rows) }),
  });
}

/** Hard delete: the id becomes a tombstone. Relink its transactions first in the same save if they should keep it. */
export function useDeleteMerchant() {
  const replica = useReplica();
  return useMutation({
    mutationFn: (merchant: Pick<Merchant, "id" | "user">) =>
      replica().save({ deletion: [deletionRow("merchant", merchant.id, merchant.user)] }),
  });
}

export function buildMerchant(
  input: { readonly title: string },
  context: { readonly user: number; readonly now?: number; readonly id?: string },
): Merchant {
  return {
    id: context.id ?? crypto.randomUUID(),
    user: context.user,
    changed: context.now ?? Math.floor(Date.now() / 1000),
    title: input.title.trim(),
    mcc: null,
  };
}
