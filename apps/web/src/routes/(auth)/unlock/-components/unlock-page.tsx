import { useForm } from "@tanstack/react-form";
import { useNavigate } from "@tanstack/react-router";
import { WarningIcon } from "@phosphor-icons/react";
import { useState } from "react";

import { Alert, AlertDescription, AlertTitle } from "#/components/ui/alert.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Card, CardContent } from "#/components/ui/card.tsx";
import { Checkbox } from "#/components/ui/checkbox.tsx";
import { Field, FieldError, FieldGroup, FieldLabel } from "#/components/ui/field.tsx";
import { Input } from "#/components/ui/input.tsx";
import { Spinner } from "#/components/ui/spinner.tsx";
import { ForgetDataDialog } from "#/features/forget-data/index.ts";
import { shownError } from "#/lib/field-error.ts";
import { useStayUnlocked, useUnlock } from "#/shared/api/zenmoney/session.ts";
import { WrongPassphraseError } from "#/shared/api/zenmoney/vault.ts";
import { m } from "#/shared/i18n/messages.js";

import { sessionErrorMessage } from "../../-lib/error-message.ts";

export function UnlockPage() {
  const unlock = useUnlock();
  const navigate = useNavigate();
  // The stored choice is read from this device after the first render; the box follows it until
  // the reader ticks it, and the submit stores what it shows.
  const stored = useStayUnlocked().value;
  const [ticked, setTicked] = useState<boolean>();
  const stayUnlocked = ticked ?? stored;

  const form = useForm({
    defaultValues: { passphrase: "" },
    onSubmit: async ({ value }) => {
      await unlock.mutateAsync({ passphrase: value.passphrase, stayUnlocked }).catch(() => {});
    },
  });

  // A wrong passphrase belongs to the field; anything else (storage) is a message of its own.
  const wrong = unlock.error instanceof WrongPassphraseError;

  return (
    <>
      <h1 className="type-headline">{m.unlock_title()}</h1>
      <Card>
        <CardContent>
          <form
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              void form.handleSubmit();
            }}
          >
            <FieldGroup>
              <form.Field
                name="passphrase"
                validators={{
                  onChange: ({ value }) =>
                    value === "" ? m.unlock_passphrase_required() : undefined,
                }}
              >
                {(field) => {
                  const error =
                    shownError(field.state.meta, form.state.submissionAttempts) ??
                    (wrong ? sessionErrorMessage(unlock.error) : undefined);
                  return (
                    <Field data-invalid={error ? true : undefined}>
                      <FieldLabel htmlFor={field.name}>{m.passphrase_label()}</FieldLabel>
                      <Input
                        id={field.name}
                        name={field.name}
                        type="password"
                        autoComplete="current-password"
                        // the one field of the screen
                        autoFocus
                        value={field.state.value}
                        onChange={(event) => {
                          unlock.reset();
                          field.handleChange(event.target.value);
                        }}
                        onBlur={field.handleBlur}
                        aria-invalid={error ? true : undefined}
                        disabled={unlock.isPending}
                      />
                      {error && <FieldError>{error}</FieldError>}
                    </Field>
                  );
                }}
              </form.Field>
              <Field orientation="horizontal">
                <Checkbox
                  id="stay-unlocked"
                  checked={stayUnlocked}
                  onCheckedChange={(checked) => setTicked(checked)}
                  disabled={unlock.isPending}
                />
                <FieldLabel htmlFor="stay-unlocked">{m.stay_unlocked_label()}</FieldLabel>
              </Field>
              {unlock.error && !wrong && (
                <Alert variant="destructive" role="alert">
                  <WarningIcon />
                  <AlertTitle>{m.unlock_failed()}</AlertTitle>
                  <AlertDescription>{sessionErrorMessage(unlock.error)}</AlertDescription>
                </Alert>
              )}
              <Button type="submit" size="lg" disabled={unlock.isPending}>
                {unlock.isPending && <Spinner data-icon="inline-start" />}
                {m.unlock_submit()}
              </Button>
            </FieldGroup>
          </form>
        </CardContent>
      </Card>
      <ForgetDataDialog
        variant="forgot"
        className="self-center"
        onForgotten={() => void navigate({ to: "/connect", replace: true })}
      />
    </>
  );
}
