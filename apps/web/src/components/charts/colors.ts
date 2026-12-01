/** Categorical colour for a slot; past the 7th everything folds into "other". */
export const seriesColor = (slot: number) => (slot < 7 ? `var(--series-${slot + 1})` : 'var(--series-other)')
export const SERIES_SLOTS = 7
