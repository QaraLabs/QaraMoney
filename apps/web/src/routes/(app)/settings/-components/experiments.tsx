import { useSelector } from "@tanstack/react-store";
import { useId } from "react";

import { SegmentedControl } from "#/components/segmented-control.tsx";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "#/components/ui/card.tsx";
import { Field, FieldContent, FieldDescription, FieldTitle } from "#/components/ui/field.tsx";
import { ToggleGroupItem } from "#/components/ui/toggle-group.tsx";
import { transactionsView } from "#/lib/device-preferences.ts";
import { m } from "#/shared/i18n/messages.js";

const VIEWS = ["standard", "advanced"] as const;

/** Ideas being tried out, each a choice kept on this device and undone in the same place. */
export function Experiments() {
  const view = useSelector(transactionsView.atom);
  const titleId = useId();
  const descriptionId = useId();
  return (
    <Card>
      <CardHeader>
        <CardTitle>{m.settings_experiments()}</CardTitle>
        <CardDescription>{m.settings_experiments_description()}</CardDescription>
      </CardHeader>
      <CardContent>
        <Field orientation="horizontal" className="flex-wrap justify-between">
          <FieldContent>
            <FieldTitle id={titleId}>{m.settings_transactions_view()}</FieldTitle>
            <FieldDescription id={descriptionId}>
              {m.settings_transactions_view_description()}
            </FieldDescription>
          </FieldContent>
          <SegmentedControl
            aria-labelledby={titleId}
            aria-describedby={descriptionId}
            value={view}
            values={VIEWS}
            onValueChange={transactionsView.set}
            className="max-sm:w-full"
          >
            <ToggleGroupItem value="standard">
              {m.settings_transactions_view_standard()}
            </ToggleGroupItem>
            <ToggleGroupItem value="advanced">
              {m.settings_transactions_view_advanced()}
            </ToggleGroupItem>
          </SegmentedControl>
        </Field>
      </CardContent>
    </Card>
  );
}
