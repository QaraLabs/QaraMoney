import { useT } from '../i18n/index.ts'

export function Placeholder({ title }: { title: string }) {
  const t = useT()
  return (
    <section className="page">
      <h1>{title}</h1>
      <p className="muted">{t('notBuilt')}</p>
    </section>
  )
}
