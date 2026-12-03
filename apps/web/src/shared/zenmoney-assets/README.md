# ZenMoney artwork

ZenMoney's own bank logos and category icons, unedited. They are not covered by this repository's
MIT licence; see [`NOTICE.md`](../../../../../NOTICE.md) before reusing them anywhere.

- `banks/ic_bank_<company id>_54px.svg`: a bank's logo, in its own colours, looked up by
  `account.company` in [`lib/bank-logo.ts`](../../lib/bank-logo.ts). An account with no logo, or
  one whose logo fails to load, shows the glyph for its type.
- `categories/a<icon id>.svg`: a category icon, one colour, looked up by the full `tag.icon` value
  (such as `3004_taxi`) in [`lib/category-icon.ts`](../../lib/category-icon.ts) and drawn through a
  CSS mask in the chip's colour.

Both lookups glob this folder, so a file added here is picked up by its name; there is no list to
update. The category icon picker in Settings offers every file in `categories/`.

## Updating

ZenMoney does not publish this artwork on its own. The copy here comes from
[Zerro](https://github.com/ardov/zerro), which keeps the same files, under the same names, in
`src/6-shared/zenmoney-assets/`. When ZenMoney adds a bank or an icon and Zerro picks it up, bring
it over from the repository root:

```sh
git clone --depth 1 --filter=blob:none --sparse https://github.com/ardov/zerro /tmp/zerro
git -C /tmp/zerro sparse-checkout set src/6-shared/zenmoney-assets

src=/tmp/zerro/src/6-shared/zenmoney-assets
dest=apps/web/src/shared/zenmoney-assets
rsync -a --delete --include='ic_bank_[0-9]*_54px.svg' --exclude='*' "$src/banks/" "$dest/banks/"
rsync -a --delete --include='a[0-9]*.svg' --exclude='*' "$src/categories/" "$dest/categories/"
```

Only the numbered logos and the `a<id>` icons are taken. Zerro's placeholders
(`ic_unknown_bank_*`, `no_category.svg`) and its TypeScript are left behind: this app has its own
fallbacks and lookups. `--delete` removes a file Zerro no longer has, so read `git status`
afterwards and check the result on `/design-system` in both themes: a logo drawn in near-black
needs its id added to `darkLogos` in
[`components/account-glyph.tsx`](../../components/account-glyph.tsx).
