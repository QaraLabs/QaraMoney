// Category (ZenMoney tag) display helpers.

/**
 * A ZenMoney tag colour (ARGB packed into an unsigned 32-bit integer) as a CSS colour, or undefined when the tag has
 * none. Used only as the icon chip's colour, never to colour a row (DESIGN.md, Color).
 */
export function tagColor(argb: number | null): string | undefined {
  if (argb === null || !Number.isInteger(argb) || argb < 0 || argb > 0xffffffff) return undefined;
  const alpha = Math.floor(argb / 0x1000000) & 0xff;
  const red = (argb >>> 16) & 0xff;
  const green = (argb >>> 8) & 0xff;
  const blue = argb & 0xff;
  // an unset alpha byte means opaque in data written by older clients
  const opacity = alpha === 0 ? 1 : Math.round((alpha / 255) * 100) / 100;
  return `rgb(${red} ${green} ${blue} / ${opacity})`;
}
