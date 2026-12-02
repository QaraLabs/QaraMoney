import { TrashIcon } from "@phosphor-icons/react";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "#/components/ui/alert-dialog.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Spinner } from "#/components/ui/spinner.tsx";
import { toast } from "#/components/ui/toast.tsx";
import { useForget } from "#/shared/api/zenmoney/session.ts";
import { m } from "#/shared/i18n/messages.js";

// Deletes the encrypted token and copy from this browser, behind a confirmation. The ZenMoney
// account itself is never touched. `button` is the destructive action in Settings; `forgot` is the
// quiet "Forgot the passphrase?" link under the unlock form, whose dialog explains the way out
// before offering it.
export function ForgetDataDialog({
  variant = "button",
  className,
  onForgotten,
}: {
  variant?: "button" | "forgot";
  className?: string;
  onForgotten?: () => void;
}) {
  const forget = useForget();
  const forgot = variant === "forgot";
  return (
    <AlertDialog>
      {forgot ? (
        <AlertDialogTrigger render={<Button variant="link" className={className} />}>
          {m.unlock_forgot()}
        </AlertDialogTrigger>
      ) : (
        <AlertDialogTrigger render={<Button variant="destructive" className={className} />}>
          <TrashIcon data-icon="inline-start" />
          {m.forget_trigger()}
        </AlertDialogTrigger>
      )}
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{forgot ? m.unlock_forgot() : m.forget_title()}</AlertDialogTitle>
          {forgot ? (
            <AlertDialogDescription render={<div />} className="flex flex-col gap-1">
              <p>{m.forgot_passphrase_lost()}</p>
              <p>{m.forgot_passphrase_way_out()}</p>
            </AlertDialogDescription>
          ) : (
            <AlertDialogDescription>{m.forget_description()}</AlertDialogDescription>
          )}
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{m.cancel()}</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={forget.isPending}
            onClick={() =>
              forget.mutate(undefined, {
                onSuccess: () => onForgotten?.(),
                onError: () =>
                  toast.add({
                    title: m.forget_failed(),
                    description: m.auth_error_storage(),
                    type: "error",
                  }),
              })
            }
          >
            {forget.isPending && <Spinner data-icon="inline-start" />}
            {forgot ? m.forget_trigger() : m.forget_confirm()}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
