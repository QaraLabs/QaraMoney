import { useForm } from "@tanstack/react-form";
import { CopyIcon, KeyIcon } from "@phosphor-icons/react";
import { useState } from "react";

import { Button } from "#/components/ui/button.tsx";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "#/components/ui/dialog.tsx";
import { Field, FieldError, FieldGroup, FieldLabel } from "#/components/ui/field.tsx";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "#/components/ui/input-group.tsx";
import { Input } from "#/components/ui/input.tsx";
import { Spinner } from "#/components/ui/spinner.tsx";
import { toast } from "#/components/ui/toast.tsx";
import { shownError } from "#/lib/field-error.ts";
import { useRevealToken } from "#/shared/api/zenmoney/session.ts";
import { WrongPassphraseError } from "#/shared/api/zenmoney/vault.ts";
import { m } from "#/shared/i18n/messages.js";

// Shows the ZenMoney token this device keeps, to copy it into another client or device. The
// passphrase proves the reader may see it; the token leaves memory when the dialog closes.
export function RevealTokenDialog() {
  const [open, setOpen] = useState(false);
  const reveal = useRevealToken();

  const form = useForm({
    defaultValues: { passphrase: "" },
    onSubmit: async ({ value }) => {
      await reveal.mutateAsync(value.passphrase).catch((error: unknown) => {
        if (!(error instanceof WrongPassphraseError)) {
          toast.add({
            title: m.token_reveal_failed(),
            description: m.auth_error_storage(),
            type: "error",
          });
        }
      });
    },
  });

  const copy = (token: string) =>
    void navigator.clipboard.writeText(token).then(
      () => toast.add({ title: m.token_copied(), type: "success" }),
      () => toast.add({ title: m.token_copy_failed(), type: "error" }),
    );

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) {
          form.reset();
          reveal.reset();
        }
      }}
    >
      <DialogTrigger render={<Button variant="secondary" />}>
        <KeyIcon data-icon="inline-start" />
        {m.token_reveal()}
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{m.token_reveal()}</DialogTitle>
          <DialogDescription>{m.token_reveal_description()}</DialogDescription>
        </DialogHeader>
        {reveal.data === undefined ? (
          <form
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              void form.handleSubmit();
            }}
          >
            <FieldGroup className="mt-4">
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
                    (reveal.error instanceof WrongPassphraseError
                      ? m.auth_error_passphrase()
                      : undefined);
                  return (
                    <Field data-invalid={error ? true : undefined}>
                      <FieldLabel htmlFor="reveal-passphrase">{m.passphrase_current()}</FieldLabel>
                      <Input
                        id="reveal-passphrase"
                        type="password"
                        autoComplete="current-password"
                        value={field.state.value}
                        onChange={(event) => {
                          reveal.reset();
                          field.handleChange(event.target.value);
                        }}
                        onBlur={field.handleBlur}
                        aria-invalid={error ? true : undefined}
                      />
                      {error && <FieldError>{error}</FieldError>}
                    </Field>
                  );
                }}
              </form.Field>
            </FieldGroup>
            <DialogFooter className="mt-6">
              <DialogClose render={<Button variant="ghost" type="button" />}>
                {m.cancel()}
              </DialogClose>
              <Button type="submit" disabled={reveal.isPending}>
                {reveal.isPending && <Spinner data-icon="inline-start" />}
                {m.token_reveal_submit()}
              </Button>
            </DialogFooter>
          </form>
        ) : (
          <>
            <Field className="mt-4">
              <FieldLabel htmlFor="zenmoney-token">{m.connect_token_label()}</FieldLabel>
              <InputGroup>
                <InputGroupInput
                  id="zenmoney-token"
                  readOnly
                  value={reveal.data}
                  spellCheck={false}
                  onFocus={(event) => event.target.select()}
                />
                <InputGroupAddon align="inline-end">
                  <InputGroupButton
                    size="icon-sm"
                    variant="quiet"
                    aria-label={m.token_copy()}
                    onClick={() => copy(reveal.data)}
                  >
                    <CopyIcon />
                  </InputGroupButton>
                </InputGroupAddon>
              </InputGroup>
            </Field>
            <DialogFooter className="mt-6">
              <DialogClose render={<Button variant="ghost" type="button" />}>
                {m.close()}
              </DialogClose>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
