// Some ZenMoney clients keep their own settings as reminders with a JSON comment, tied to a dedicated zero-balance account.
// They never produce money movements; screens hide them and never write them.
import type { Account, Reminder } from '@qaramoney/zenmoney-api'

export function isServiceReminder(r: Pick<Reminder, 'income' | 'outcome' | 'comment'>): boolean {
  if (Number(r.income) !== 1 || Number(r.outcome) !== 0 || !r.comment?.startsWith('{')) return false
  try {
    const data: unknown = JSON.parse(r.comment)
    return typeof data === 'object' && data !== null && typeof (data as { type?: unknown }).type === 'string'
  } catch {
    return false
  }
}

/** Ids of service reminders and of accounts used only by them (zero balance, no regular reminder). */
export function serviceIds(reminders: readonly Reminder[], accounts: readonly Account[]): { reminders: Set<string>; accounts: Set<string> } {
  const service = new Set<string>()
  const used = new Set<string>()
  const regular = new Set<string>()
  for (const r of reminders) {
    if (isServiceReminder(r)) {
      service.add(r.id)
      used.add(r.incomeAccount).add(r.outcomeAccount)
    } else regular.add(r.incomeAccount).add(r.outcomeAccount)
  }
  const ids = new Set(accounts.filter(a => used.has(a.id) && !regular.has(a.id) && Number(a.balance ?? 0) === 0).map(a => a.id))
  return { reminders: service, accounts: ids }
}
