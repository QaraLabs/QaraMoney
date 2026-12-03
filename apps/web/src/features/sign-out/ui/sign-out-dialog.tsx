import { SignOutIcon } from "@phosphor-icons/react";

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
import { useSignOut } from "#/shared/api/zenmoney/session.ts";
import { m } from "#/shared/i18n/messages.js";

// Signs out: deletes the token and the copy of the data from this browser, behind a confirmation.
// The ZenMoney account itself is never touched.
export function SignOutDialog({
  className,
  onSignedOut,
}: {
  className?: string;
  onSignedOut?: () => void;
}) {
  const signOut = useSignOut();
  return (
    <AlertDialog>
      <AlertDialogTrigger render={<Button variant="destructive" className={className} />}>
        <SignOutIcon data-icon="inline-start" />
        {m.sign_out()}
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{m.sign_out_title()}</AlertDialogTitle>
          <AlertDialogDescription>{m.sign_out_description()}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{m.cancel()}</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={signOut.isPending}
            onClick={() =>
              signOut.mutate(undefined, {
                onSuccess: () => onSignedOut?.(),
                onError: () =>
                  toast.add({
                    title: m.sign_out_failed(),
                    description: m.auth_error_storage(),
                    type: "error",
                  }),
              })
            }
          >
            {signOut.isPending && <Spinner data-icon="inline-start" />}
            {m.sign_out()}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
