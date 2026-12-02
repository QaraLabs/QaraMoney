import { useForm } from "@tanstack/react-form";
import { EyeIcon, EyeSlashIcon, KeyIcon, WarningIcon } from "@phosphor-icons/react";
import { useState } from "react";

import { Alert, AlertDescription, AlertTitle } from "#/components/ui/alert.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Card, CardContent, CardTitle } from "#/components/ui/card.tsx";
import { Checkbox } from "#/components/ui/checkbox.tsx";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "#/components/ui/field.tsx";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "#/components/ui/input-group.tsx";
import { Input } from "#/components/ui/input.tsx";
import { Spinner } from "#/components/ui/spinner.tsx";
import { shownError } from "#/lib/field-error.ts";
import { MIN_PASSPHRASE, passphraseProblem } from "#/lib/passphrase.ts";
import { useConnect, useStartDemo } from "#/shared/api/zenmoney/session.ts";
import { m } from "#/shared/i18n/messages.js";

import { sessionErrorMessage } from "../../-lib/error-message.ts";

const TOKEN_PAGE = "https://zerro.app/token";

export function ConnectPage() {
  const connect = useConnect();
  const demo = useStartDemo();
  const [showToken, setShowToken] = useState(false);

  const form = useForm({
    // Staying unlocked is on by default: a reload opens the app without the passphrase.
    defaultValues: { token: "", passphrase: "", confirm: "", stayUnlocked: true },
    onSubmit: async ({ value }) => {
      // the session opens on success and the layout moves on; a failure shows below the form
      await connect
        .mutateAsync({
          token: value.token.trim(),
          passphrase: value.passphrase,
          stayUnlocked: value.stayUnlocked,
        })
        .catch(() => {});
    },
  });

  const busy = connect.isPending || demo.isPending;
  const failure = connect.error ?? demo.error;

  return (
    <>
      <h1 className="type-headline">{m.connect_title()}</h1>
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
                name="token"
                validators={{
                  onChange: ({ value }) =>
                    value.trim() === "" ? m.connect_token_required() : undefined,
                }}
              >
                {(field) => {
                  const error = shownError(field.state.meta, form.state.submissionAttempts);
                  return (
                    <Field data-invalid={error ? true : undefined}>
                      <FieldLabel htmlFor={field.name}>{m.connect_token_label()}</FieldLabel>
                      <InputGroup>
                        <InputGroupAddon>
                          <KeyIcon />
                        </InputGroupAddon>
                        <InputGroupInput
                          id={field.name}
                          name={field.name}
                          type={showToken ? "text" : "password"}
                          autoComplete="off"
                          spellCheck={false}
                          placeholder={m.connect_token_placeholder()}
                          value={field.state.value}
                          onChange={(event) => field.handleChange(event.target.value)}
                          onBlur={field.handleBlur}
                          aria-invalid={error ? true : undefined}
                          disabled={busy}
                        />
                        <InputGroupAddon align="inline-end">
                          <InputGroupButton
                            size="icon-sm"
                            variant="quiet"
                            aria-label={showToken ? m.connect_token_hide() : m.connect_token_show()}
                            aria-pressed={showToken}
                            onClick={() => setShowToken((shown) => !shown)}
                          >
                            {showToken ? <EyeSlashIcon /> : <EyeIcon />}
                          </InputGroupButton>
                        </InputGroupAddon>
                      </InputGroup>
                      {error ? (
                        <FieldError>{error}</FieldError>
                      ) : (
                        <FieldDescription>
                          {m.connect_token_help()}{" "}
                          <a href={TOKEN_PAGE} target="_blank" rel="noreferrer">
                            zerro.app/token
                          </a>
                        </FieldDescription>
                      )}
                    </Field>
                  );
                }}
              </form.Field>
              <form.Field
                name="passphrase"
                validators={{ onChange: ({ value }) => passphraseProblem(value) }}
              >
                {(field) => {
                  const error = shownError(field.state.meta, form.state.submissionAttempts);
                  return (
                    <Field data-invalid={error ? true : undefined}>
                      <FieldLabel htmlFor={field.name}>{m.passphrase_label()}</FieldLabel>
                      <Input
                        id={field.name}
                        name={field.name}
                        type="password"
                        autoComplete="new-password"
                        value={field.state.value}
                        onChange={(event) => field.handleChange(event.target.value)}
                        onBlur={field.handleBlur}
                        aria-invalid={error ? true : undefined}
                        disabled={busy}
                      />
                      {error ? (
                        <FieldError>{error}</FieldError>
                      ) : (
                        <FieldDescription>
                          {m.connect_passphrase_help({ count: MIN_PASSPHRASE })}
                        </FieldDescription>
                      )}
                    </Field>
                  );
                }}
              </form.Field>
              <form.Field
                name="confirm"
                validators={{
                  onChangeListenTo: ["passphrase"],
                  onChange: ({ value, fieldApi }) =>
                    value !== fieldApi.form.getFieldValue("passphrase")
                      ? m.connect_confirm_mismatch()
                      : undefined,
                }}
              >
                {(field) => {
                  const error = shownError(field.state.meta, form.state.submissionAttempts);
                  return (
                    <Field data-invalid={error ? true : undefined}>
                      <FieldLabel htmlFor={field.name}>{m.connect_confirm_label()}</FieldLabel>
                      <Input
                        id={field.name}
                        name={field.name}
                        type="password"
                        autoComplete="new-password"
                        value={field.state.value}
                        onChange={(event) => field.handleChange(event.target.value)}
                        onBlur={field.handleBlur}
                        aria-invalid={error ? true : undefined}
                        disabled={busy}
                      />
                      {error && <FieldError>{error}</FieldError>}
                    </Field>
                  );
                }}
              </form.Field>
              <form.Field name="stayUnlocked">
                {(field) => (
                  <Field orientation="horizontal">
                    <Checkbox
                      id={field.name}
                      name={field.name}
                      checked={field.state.value}
                      onCheckedChange={(checked) => field.handleChange(checked)}
                      disabled={busy}
                    />
                    <FieldLabel htmlFor={field.name}>{m.stay_unlocked_label()}</FieldLabel>
                  </Field>
                )}
              </form.Field>
              {failure && (
                <Alert variant="destructive" role="alert">
                  <WarningIcon />
                  <AlertTitle>{m.connect_failed()}</AlertTitle>
                  <AlertDescription>{sessionErrorMessage(failure)}</AlertDescription>
                </Alert>
              )}
              <Button type="submit" size="lg" disabled={busy}>
                {connect.isPending && <Spinner data-icon="inline-start" />}
                {connect.isPending ? m.connect_submitting() : m.connect_submit()}
              </Button>
            </FieldGroup>
          </form>
        </CardContent>
      </Card>
      {/* The offer is one header: the question and the button to open the demo beside it. */}
      <Card size="sm">
        <CardContent className="flex flex-wrap items-center justify-between gap-3">
          <CardTitle>{m.connect_demo_title()}</CardTitle>
          <Button variant="secondary" disabled={busy} onClick={() => demo.mutate()}>
            {demo.isPending && <Spinner data-icon="inline-start" />}
            {m.connect_demo()}
          </Button>
        </CardContent>
      </Card>
    </>
  );
}
