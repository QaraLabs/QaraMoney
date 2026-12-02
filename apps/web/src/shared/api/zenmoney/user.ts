import type { User } from "./schema";
import { useCollection } from "./session";

export type { User };

// ZenMoney returns the signed-in user first; family members, if any, follow. The previous client relied on this.
const selectUser = (c: { readonly list: readonly User[] }) => c.list[0] ?? null;

/** The signed-in user: main currency (`currency`), budget month start (`monthStartDay`). */
export function useUser() {
  return useCollection("user", selectUser);
}
