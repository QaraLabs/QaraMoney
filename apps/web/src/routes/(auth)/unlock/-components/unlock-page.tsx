import { useForm } from "@tanstack/react-form";
import { useNavigate } from "@tanstack/react-router";
import { TriangleAlertIcon } from "lucide-react";

import { Alert, AlertDescription, AlertTitle } from "#/components/ui/alert.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Card, CardContent } from "#/components/ui/card.tsx";
import { Field, FieldError, FieldGroup, FieldLabel } from "#/components/ui/field.tsx";
import { Input } from "#/components/ui/input.tsx";
import { ForgetDataDialog } from "#/features/forget-data/index.ts";
import { shownError } from "#/lib/field-error.ts";
import { useUnlock } from "#/shared/api/zenmoney/session.ts";
import { WrongPassphraseError } from "#/shared/api/zenmoney/vault.ts";
import { m } from "#/shared/i18n/messages.js";

import { sessionErrorMessage } from "../../-lib/error-message.ts";

export function UnlockPage() {
  const unlock = useUnlock();
  const navigate = useNavigate();

  const form = useForm({
    defaultValues: { passphrase: "" },
    onSubmit: async ({ value }) => {
      await unlock.mutateAsync(value.passphrase).catch(() => {});
    },
  });

  // A wrong passphrase belongs to the field; anything else (storage) is a message of its own.
  const wrong = unlock.error instanceof WrongPassphraseError;

  return (
    <>
      <div className="flex flex-col gap-2">
        <h1 className="type-title">{m.unlock_title()}</h1>
        <p className="text-muted-foreground">{m.unlock_intro()}</p>
      </div>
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
              {unlock.error && !wrong && (
                <Alert variant="destructive" role="alert">
                  <TriangleAlertIcon />
                  <AlertTitle>{m.unlock_failed()}</AlertTitle>
                  <AlertDescription>{sessionErrorMessage(unlock.error)}</AlertDescription>
                </Alert>
              )}
              <Button type="submit" loading={unlock.isPending}>
                {m.unlock_submit()}
              </Button>
            </FieldGroup>
          </form>
        </CardContent>
      </Card>
      <div className="flex flex-col gap-2">
        <p className="type-label font-normal text-muted-foreground">{m.unlock_forgot()}</p>
        <ForgetDataDialog
          className="self-start"
          onForgotten={() => void navigate({ to: "/connect", replace: true })}
        />
      </div>
    </>
  );
}
