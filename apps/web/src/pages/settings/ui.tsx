// Small pieces shared by the settings sections.
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { errorText as message, useT } from '../../i18n/index.ts'

export { message }

/** Runs an async action with busy / error state; returns true when it succeeded. */
export function useAction() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const run = async (action: () => Promise<unknown>) => {
    setBusy(true)
    setError(null)
    try {
      await action()
      return true
    } catch (e) {
      setError(message(e))
      return false
    } finally {
      setBusy(false)
    }
  }
  return { busy, error, setError, run }
}

/** A modal side sheet (native <dialog>, same look as the operation and account forms). */
export function Sheet({ title, onClose, onSubmit, children, foot }: { title: string; onClose: () => void; onSubmit: () => Promise<boolean>; children: ReactNode; foot: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const t = useT()
  useEffect(() => {
    dialog.current?.showModal()
    dialog.current?.querySelector<HTMLElement>('input, select')?.focus()
  }, [])
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (await onSubmit()) dialog.current?.close()
  }
  return (
    <dialog ref={dialog} className="sheet" onClose={onClose} aria-label={title}>
      <form onSubmit={submit}>
        <header className="sheet-head">
          <h2>{title}</h2>
          <button type="button" className="button icon" aria-label={t('close')} onClick={() => dialog.current?.close()}>
            ×
          </button>
        </header>
        {children}
        <footer className="sheet-foot">{foot}</footer>
      </form>
    </dialog>
  )
}

export const ErrorText = ({ error }: { error: string | null }) =>
  error ? (
    <p className="bad" role="alert">
      {error}
    </p>
  ) : null
