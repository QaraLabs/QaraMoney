import { cn } from "cn";

import { getLocale } from "#/shared/i18n/runtime.js";

// Screenshots of the demo in `public/landing/<locale>/<name>-<theme>.webp`: the whole Overview,
// and single cards of the app (with a little page around them) for the features. They are taken
// from the running demo at 1440x900 in each language and theme; `design/screens/` keeps the
// English dark set the design file uses.
// The intrinsic sizes keep the page from shifting while they load.
const shots = {
  overview: [2112, 1320],
  phone: [600, 1298],
  savings: [1360, 706],
  breakdown: [1360, 683],
  trends: [1360, 638],
  transactions: [1360, 1173],
} as const;

type ShotName = keyof typeof shots;

interface LandingShotProps extends Omit<React.ComponentProps<"img">, "src" | "width" | "height"> {
  name: ShotName;
}

// One screenshot in the reader's language and theme. The server does not know the theme, so both
// are in the page and the theme class on <html> shows one; a lazy image that is not displayed is
// never fetched.
function LandingShot({ name, alt = "", className, ...props }: LandingShotProps) {
  const [width, height] = shots[name];
  const base = `/landing/${getLocale()}/${name}`;
  const themes = [
    { theme: "dark", shown: "not-dark:hidden" },
    { theme: "light", shown: "dark:hidden" },
  ] as const;
  return themes.map(({ theme, shown }) => (
    <img
      key={theme}
      data-slot="landing-shot"
      src={`${base}-${theme}.webp`}
      width={width}
      height={height}
      alt={alt}
      loading="lazy"
      decoding="async"
      className={cn("block h-auto max-w-full", shown, className)}
      {...props}
    />
  ));
}

export { LandingShot };
