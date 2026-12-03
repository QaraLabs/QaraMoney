// Payees ZenMoney knows by id.
import { useMutation } from "@tanstack/react-query";

import { referrersOf, rewriteReferences, type Referrers } from "./references";
import { deletionRow, type Collection } from "./replica";
import type { DiffPayload, Merchant } from "./schema";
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

/**
 * Deletes a payee in one save: its transactions and planned operations are unlinked from it and keep its name as
 * their payee text, so they read as before. Refused as a whole, it is undone as a whole.
 */
export function useDeleteMerchant() {
  const replica = useReplica();
  return useMutation({
    mutationFn: (merchant: Merchant) => {
      const r = replica();
      return r.save(planMerchantDeletion(merchant, referrersOf(r)));
    },
  });
}

/** Merges `source` into `target` in one save (see `planMerchantMerge`). */
export function useMergeMerchant() {
  const replica = useReplica();
  return useMutation({
    mutationFn: ({ source, target }: { readonly source: Merchant; readonly target: Merchant }) => {
      const r = replica();
      return r.save(planMerchantMerge(source, target, referrersOf(r)));
    },
  });
}

/** The save that deletes a payee (see `useDeleteMerchant`). */
export function planMerchantDeletion(merchant: Merchant, referrers: Referrers): DiffPayload {
  return {
    ...rewriteReferences(referrers, (row) =>
      row.merchant === merchant.id
        ? { merchant: null, payee: row.payee ?? merchant.title }
        : undefined,
    ),
    deletion: [deletionRow("merchant", merchant.id, merchant.user)],
  };
}

/**
 * The save that merges `source` into `target`: every transaction and planned operation linked to `source` links to
 * `target`, a payee text that was `source`'s name (or none) becomes `target`'s, any other text (a bank's own
 * wording) stays, and `source` is deleted.
 */
export function planMerchantMerge(
  source: Merchant,
  target: Merchant,
  referrers: Referrers,
): DiffPayload {
  if (source.id === target.id) throw new Error(`Payee ${source.id} cannot be merged into itself`);
  return {
    ...rewriteReferences(referrers, (row) =>
      row.merchant === source.id
        ? {
            merchant: target.id,
            payee: row.payee === null || row.payee === source.title ? target.title : row.payee,
          }
        : undefined,
    ),
    deletion: [deletionRow("merchant", source.id, source.user)],
  };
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
