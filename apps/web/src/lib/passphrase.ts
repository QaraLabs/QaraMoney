import { m } from "#/shared/i18n/messages.js";

/** The passphrase derives the key that encrypts everything on this device; short ones are easy to guess offline. */
export const MIN_PASSPHRASE = 8;

export const passphraseProblem = (value: string): string | undefined =>
  value.length < MIN_PASSPHRASE ? m.passphrase_too_short({ count: MIN_PASSPHRASE }) : undefined;
