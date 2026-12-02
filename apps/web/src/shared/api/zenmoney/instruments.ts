import { useCallback } from "react";

import type { Collection } from "./replica";
import type { Instrument } from "./schema";
import { useCollection } from "./session";

export type { Instrument };

/** By numeric id: what `convert`, `sumConverted` and `formatMoney` in `#/lib/money` take. */
const selectById = (c: Collection<Instrument>): ReadonlyMap<number, Instrument> =>
  new Map(c.list.map((i) => [i.id, i]));

export function useInstruments() {
  return useCollection("instrument", selectById);
}

export function useInstrument(id: number | undefined) {
  const select = useCallback(
    (c: Collection<Instrument>) => (id === undefined ? undefined : c.byId.get(String(id))),
    [id],
  );
  return useCollection("instrument", select);
}
