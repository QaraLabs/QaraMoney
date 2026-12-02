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

// Deletes the encrypted token and copy from this browser, behind a confirmation. Used where the
// passphrase is lost (unlock) and in Settings. The ZenMoney account itself is never touched.
export function ForgetDataDialog({
  className,
  onForgotten,
}: {
  className?: string;
  onForgotten?: () => void;
}) {
  const forget = useForget();
  return (
    <AlertDialog>
      <AlertDialogTrigger render={<Button variant="destructive" className={className} />}>
        <TrashIcon data-icon="inline-start" />
        {m.forget_trigger()}
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{m.forget_title()}</AlertDialogTitle>
          <AlertDialogDescription>{m.forget_description()}</AlertDialogDescription>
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
            {m.forget_confirm()}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
