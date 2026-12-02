import { useForm } from "@tanstack/react-form";
import { KeyRoundIcon } from "lucide-react";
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
import { Input } from "#/components/ui/input.tsx";
import { toast } from "#/components/ui/toast.tsx";
import { shownError } from "#/lib/field-error.ts";
import { passphraseProblem } from "#/lib/passphrase.ts";
import { useChangePassphrase } from "#/shared/api/zenmoney/session.ts";
import { WrongPassphraseError } from "#/shared/api/zenmoney/vault.ts";
import { m } from "#/shared/i18n/messages.js";

// Re-encrypts the data on this device under a new passphrase. The current one proves the reader
// may do it; a wrong current passphrase is that field's error.
export function ChangePassphraseDialog() {
  const [open, setOpen] = useState(false);
  const change = useChangePassphrase();

  const form = useForm({
    defaultValues: { current: "", next: "", confirm: "" },
    onSubmit: async ({ value, formApi }) => {
      try {
        await change.mutateAsync({ current: value.current, next: value.next });
      } catch (error) {
        if (!(error instanceof WrongPassphraseError)) {
          toast.add({
            title: m.passphrase_change_failed(),
            description: m.auth_error_storage(),
            type: "error",
          });
        }
        return;
      }
      toast.add({ title: m.passphrase_changed(), type: "success" });
      formApi.reset();
      setOpen(false);
    },
  });

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) {
          form.reset();
          change.reset();
        }
      }}
    >
      <DialogTrigger
        render={
          <Button variant="secondary" leadingIcon={KeyRoundIcon}>
            {m.passphrase_change()}
          </Button>
        }
      />
      <DialogContent>
        <form
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            void form.handleSubmit();
          }}
        >
          <DialogHeader>
            <DialogTitle>{m.passphrase_change()}</DialogTitle>
            <DialogDescription>{m.passphrase_change_description()}</DialogDescription>
          </DialogHeader>
          <FieldGroup className="mt-4">
            <form.Field
              name="current"
              validators={{
                onChange: ({ value }) =>
                  value === "" ? m.unlock_passphrase_required() : undefined,
              }}
            >
              {(field) => {
                const error =
                  shownError(field.state.meta, form.state.submissionAttempts) ??
                  (change.error instanceof WrongPassphraseError
                    ? m.auth_error_passphrase()
                    : undefined);
                return (
                  <Field data-invalid={error ? true : undefined}>
                    <FieldLabel htmlFor="current-passphrase">{m.passphrase_current()}</FieldLabel>
                    <Input
                      id="current-passphrase"
                      type="password"
                      autoComplete="current-password"
                      value={field.state.value}
                      onChange={(event) => {
                        change.reset();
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
            <form.Field
              name="next"
              validators={{ onChange: ({ value }) => passphraseProblem(value) }}
            >
              {(field) => {
                const error = shownError(field.state.meta, form.state.submissionAttempts);
                return (
                  <Field data-invalid={error ? true : undefined}>
                    <FieldLabel htmlFor="new-passphrase">{m.passphrase_new()}</FieldLabel>
                    <Input
                      id="new-passphrase"
                      type="password"
                      autoComplete="new-password"
                      value={field.state.value}
                      onChange={(event) => field.handleChange(event.target.value)}
                      onBlur={field.handleBlur}
                      aria-invalid={error ? true : undefined}
                    />
                    {error && <FieldError>{error}</FieldError>}
                  </Field>
                );
              }}
            </form.Field>
            <form.Field
              name="confirm"
              validators={{
                onChangeListenTo: ["next"],
                onChange: ({ value, fieldApi }) =>
                  value !== fieldApi.form.getFieldValue("next")
                    ? m.connect_confirm_mismatch()
                    : undefined,
              }}
            >
              {(field) => {
                const error = shownError(field.state.meta, form.state.submissionAttempts);
                return (
                  <Field data-invalid={error ? true : undefined}>
                    <FieldLabel htmlFor="confirm-passphrase">
                      {m.connect_confirm_label()}
                    </FieldLabel>
                    <Input
                      id="confirm-passphrase"
                      type="password"
                      autoComplete="new-password"
                      value={field.state.value}
                      onChange={(event) => field.handleChange(event.target.value)}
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
            <DialogClose
              render={
                <Button variant="tertiary" type="button">
                  {m.cancel()}
                </Button>
              }
            />
            <Button type="submit" loading={change.isPending}>
              {m.passphrase_change_submit()}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
