import { CaretDownIcon } from "@phosphor-icons/react";

import { Button } from "#/components/ui/button.tsx";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "#/components/ui/dropdown-menu.tsx";
import { m } from "#/shared/i18n/messages.js";

import type { EditorKind } from "../-lib/draft.ts";

export const kindLabel: Record<EditorKind, () => string> = {
  expense: m.editor_expense,
  income: m.editor_income,
  transfer: m.editor_transfer,
  lent: m.editor_lent,
  borrowed: m.editor_borrowed,
};

// The editor's title is the kind of transaction, and the menu that changes it ("Expense ⌄").
export function EditorKindMenu({
  value,
  kinds,
  onValueChange,
}: {
  value: EditorKind;
  kinds: readonly EditorKind[];
  onValueChange: (kind: EditorKind) => void;
}) {
  const label = kindLabel[value]();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        // the label sits on the content's edge, the button's padding outside it
        render={<Button type="button" variant="ghost" className="-ml-3 min-w-0" />}
        aria-label={m.editor_kind_current({ kind: label })}
      >
        <span className="truncate type-title">{label}</span>
        <CaretDownIcon data-icon="inline-end" className="text-muted-foreground" />
      </DropdownMenuTrigger>
      <DropdownMenuContent className="w-auto">
        <DropdownMenuRadioGroup
          value={value}
          onValueChange={(next: unknown) => {
            const kind = kinds.find((k) => k === next);
            if (kind) onValueChange(kind);
          }}
        >
          {kinds.map((kind) => (
            <DropdownMenuRadioItem key={kind} value={kind}>
              {kindLabel[kind]()}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
