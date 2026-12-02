import { InvalidResponseError, ZenMoneyError } from "#/shared/api/zenmoney/client.ts";
import { InvalidTokenError } from "#/shared/api/zenmoney/session.ts";
import { NoVaultError, WrongPassphraseError } from "#/shared/api/zenmoney/vault.ts";
import { m } from "#/shared/i18n/messages.js";

/** A failed connect or unlock, in the reader's language. Developer detail stays in the console. */
export function sessionErrorMessage(error: unknown): string {
  if (error instanceof InvalidTokenError) return m.auth_error_token();
  if (error instanceof WrongPassphraseError) return m.auth_error_passphrase();
  if (error instanceof NoVaultError) return m.auth_error_no_vault();
  if (error instanceof ZenMoneyError) return m.auth_error_server();
  if (error instanceof InvalidResponseError) return m.auth_error_server();
  // fetch rejects with a TypeError when offline or blocked; the request timeout is a TimeoutError
  if (
    error instanceof TypeError ||
    (error instanceof DOMException && error.name === "TimeoutError")
  )
    return m.auth_error_network();
  // IndexedDB and Web Crypto fail with other DOMExceptions: full disk, blocked storage, private modes
  if (error instanceof DOMException) return m.auth_error_storage();
  return m.auth_error_unknown();
}
