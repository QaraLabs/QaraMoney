// Categories (ZenMoney tags). At most one parent level.
import { useMutation } from "@tanstack/react-query";

import { deletionRow, type Collection } from "./replica";
import type { Tag } from "./schema";
import { toRows, useCollection, useReplica } from "./session";

export type { Tag };

const selectTags = (c: Collection<Tag>) => c.list;

export function useTags() {
  return useCollection("tag", selectTags);
}

export function useSaveTag() {
  const replica = useReplica();
  return useMutation({
    mutationFn: (rows: Tag | readonly Tag[]) => replica().save({ tag: toRows(rows) }),
  });
}

/** Hard delete: the id becomes a tombstone. The category's budgets go with it. */
export function useDeleteTag() {
  const replica = useReplica();
  return useMutation({
    mutationFn: (tag: Pick<Tag, "id" | "user">) =>
      replica().save({ deletion: [deletionRow("tag", tag.id, tag.user)] }),
  });
}

/** A new category; `parent` must be a top-level category. */
export function buildTag(
  input: {
    readonly title: string;
    readonly parent?: string | null;
    /** Shown on income, on expenses, or both. */
    readonly income?: boolean;
    readonly expense?: boolean;
  },
  context: { readonly user: number; readonly now?: number; readonly id?: string },
): Tag {
  const income = input.income ?? false;
  const expense = input.expense ?? !income;
  return {
    id: context.id ?? crypto.randomUUID(),
    user: context.user,
    changed: context.now ?? Math.floor(Date.now() / 1000),
    title: input.title.trim(),
    parent: input.parent ?? null,
    icon: null,
    picture: null,
    color: null,
    showIncome: income,
    showOutcome: expense,
    budgetIncome: income,
    budgetOutcome: expense,
    required: null,
    archive: false,
    staticId: null,
  };
}
