// Run with `node --test` (Node strips the types). Throws on the first broken invariant of the fixture.
// The type check itself is the `satisfies DiffResponse` in diff-full.ts.
import { diffFull as d } from './diff-full.ts'

function check(ok: boolean, message: string): void {
  if (!ok) throw new Error(`fixture: ${message}`)
}

/** Exact amount in 1/10000 units; ZenMoney amounts have at most 4 decimals. */
function units(n: number): bigint {
  const s = String(n)
  check(!/e/i.test(s), `amount ${s} in exponent form`)
  const [int = '0', frac = ''] = s.split('.')
  check(frac.length <= 4, `amount ${s} has more than 4 decimals`)
  return BigInt(int + frac.padEnd(4, '0'))
}

const has = <T extends { id: unknown }>(rows: T[], id: unknown) => rows.some(r => r.id === id)
const instruments = d.instrument
const accounts = d.account

for (const t of d.tag) check(t.parent === null || d.tag.find(p => p.id === t.parent)?.parent === null, `tag ${t.id} nests deeper than one level`)

for (const a of accounts) check(has(instruments, a.instrument) && (a.company === null || has(d.company, a.company)), `account ${a.id} refs`)
check(accounts.filter(a => a.type === 'debt').length === 1, 'exactly one debt account')

for (const t of d.transaction) {
  const inAcc = accounts.find(a => a.id === t.incomeAccount)
  const outAcc = accounts.find(a => a.id === t.outcomeAccount)
  check(!!inAcc && !!outAcc, `transaction ${t.id} accounts`)
  check(t.income >= 0 && t.outcome >= 0 && t.income + t.outcome > 0, `transaction ${t.id} amounts`)
  if (t.incomeAccount === t.outcomeAccount) check(t.income === 0 || t.outcome === 0, `transaction ${t.id}: one-account row must be income or expense`)
  else check(t.income > 0 && t.outcome > 0, `transaction ${t.id}: transfer needs both amounts`)
  check(inAcc?.instrument === t.incomeInstrument && outAcc?.instrument === t.outcomeInstrument, `transaction ${t.id} instruments`)
  check((t.tag ?? []).every(id => has(d.tag, id)) && (t.merchant === null || has(d.merchant, t.merchant)), `transaction ${t.id} tag/merchant`)
  if (t.reminderMarker !== null) check(d.reminderMarker.find(m => m.id === t.reminderMarker)?.state === 'processed', `transaction ${t.id} links a processed marker`)
}

for (const m of d.reminderMarker) {
  check(has(d.reminder, m.reminder), `marker ${m.id} reminder`)
  const linked = d.transaction.some(t => t.reminderMarker === m.id)
  check(linked === (m.state === 'processed'), `marker ${m.id}: processed <=> linked`)
}

for (const b of d.budget) check(b.date.endsWith('-01') && (b.tag === null || has(d.tag, b.tag)), `budget ${b.tag} ${b.date}`)

// Balance = startBalance + incomes - outcomes of live rows; loan/deposit startBalance is metadata only.
for (const a of accounts) {
  let sum = a.type === 'loan' || a.type === 'deposit' ? 0n : units(a.startBalance)
  for (const t of d.transaction) {
    if (t.deleted) continue
    if (t.incomeAccount === a.id) sum += units(t.income)
    if (t.outcomeAccount === a.id) sum -= units(t.outcome)
  }
  check(sum === units(a.balance), `account ${a.title} balance ${a.balance} != computed ${Number(sum) / 10000}`)
}

for (const del of d.deletion) check(!has(d.merchant, del.id), `deleted ${del.id} still present`)
