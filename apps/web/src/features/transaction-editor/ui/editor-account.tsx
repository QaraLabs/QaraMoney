import { AccountGlyph } from "#/components/account-glyph.tsx";
import { Field, FieldError, FieldLabel } from "#/components/ui/field.tsx";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "#/components/ui/select.tsx";
import { accountGroup } from "#/shared/api/zenmoney/accounts.ts";
import { m } from "#/shared/i18n/messages.js";

import type { AccountOption } from "../lib/options.ts";

// An account row of the editor: the account's logo or glyph and its name, as the accounts panel
// marks it, with what the edit leaves on it at the end. Its label is for screen readers; the row
// says what it holds. Every option, the transaction's own archived account too, is in the list,
// so the closed field always names what is chosen.
export function EditorAccount({
  id,
  label,
  options,
  value,
  onValueChange,
  error,
  children,
}: {
  id: string;
  label: string;
  options: readonly AccountOption[];
  value: string;
  onValueChange: (value: string) => void;
  error: string | undefined;
  /** At the row's end, before the caret: the balance after the edit. */
  children?: React.ReactNode;
}) {
  return (
    <Field data-invalid={error ? true : undefined}>
      <FieldLabel htmlFor={id} className="sr-only">
        {label}
      </FieldLabel>
      <Select
        items={options.map((o) => ({ value: o.value, label: o.label }))}
        value={value || null}
        onValueChange={(next: string | null) => onValueChange(next ?? "")}
      >
        <SelectTrigger
          id={id}
          variant="filled"
          aria-invalid={error ? true : undefined}
          className="w-full"
        >
          {/* The mark's 32px slot sits in the row's padding, and the value clips what spills
              out of it, so the value itself moves left with the mark rather than cutting it. */}
          <SelectValue className={value ? "-ml-1.5" : undefined}>
            {(selected: string | null) => {
              const option = options.find((o) => o.value === selected);
              if (!option) return m.editor_account_placeholder();
              return (
                <>
                  <AccountMark option={option} />
                  <span className="truncate">{option.label}</span>
                </>
              );
            }}
          </SelectValue>
          {children}
        </SelectTrigger>
        <SelectContent alignItemWithTrigger={false}>
          <SelectGroup>
            {options.map((option) => (
              <SelectItem key={option.value} value={option.value}>
                <AccountMark option={option} />
                <span className="truncate">{option.label}</span>
                {option.account?.archive && (
                  <span className="ml-auto type-label text-muted-foreground">
                    {m.accounts_archived()}
                  </span>
                )}
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
      {error && <FieldError>{error}</FieldError>}
    </Field>
  );
}

function AccountMark({ option, className }: { option: AccountOption; className?: string }) {
  const { account } = option;
  return (
    <AccountGlyph
      // an account that is gone shows the plain wallet glyph
      type={account?.type ?? ""}
      company={account?.company ?? null}
      savings={account ? accountGroup(account) === "savings" : false}
      className={className}
    />
  );
}
