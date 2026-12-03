# @qaramoney/web

## 1.2.0

### Minor Changes

- 025a1ff: An experimental advanced Transactions screen (Settings → Experiments): a full-width table with columns you can move, resize and hide, and the new-transaction form always beside it for entering many in a row.
- 85e6762: Plans has a Year view: the whole year's budget as one table, with plan, actual and what is left for every category and month, plans typed right in the cells, and a context menu that copies a plan to the next month or to the end of the year.
- a46d111: The editor's category list nests subcategories under their category, and clicking a chosen category swaps it in place.
- fddd4ca: Merge transactions: tick several rows (Shift ticks a range) and merge them into one, with the amounts netted.
- a62584d: Search words combine with an amount ("taxi 1500"), and right-clicking a transaction offers to duplicate it or list every transaction with its payee, in its category, or on its account.

## 1.1.0

### Minor Changes

- 2df213b: Search and filter transactions the way GitHub does (`category:`, `account:`, `payee:`, `type:`, `amount:`, `date:`) on Transactions and the Overview; a Summary pane beside the list in place of the totals line; day headings in the Overview's list; a range of days dragged on the spending chart, with what the picked days spent, earned and netted; transactions open over the Overview in place, starting in the amount; a category with no subcategories splits by payee; the donut's total sits beside the ring.

## 1.0.0

### Major Changes

- First release. A web client for ZenMoney: accounts across banks and currencies in one balance,
  transactions with receipt items, planned operations and budgets, breakdown and trends, and a savings
  view that separates what you put in, the interest it earned and what exchange rates did to it. It
  runs in the browser, in English and Russian, light and dark, with a demo built on Kazakh banks and
  merchants.
