// Synthetic full-sync response. All values are invented, except the public instrument ids
// (USD 1, RUB 2, EUR 3, KZT 10543). Balances follow ZenMoney's balance rules and
// are checked by diff-full.test.ts. A real full sync carries no `deletion`; one is included for coverage.
import type {
  Account,
  Budget,
  DiffResponse,
  IsoDate,
  Reminder,
  ReminderMarker,
  Tag,
  Transaction,
  UnixSeconds,
} from '../types.ts'

const USER = 100001
const USD = 1
const RUB = 2
const EUR = 3
const KZT = 10543

const at = (date: IsoDate): UnixSeconds => Date.parse(`${date}T12:00:00Z`) / 1000

export const ids = {
  account: {
    wallet: '10000000-0000-4000-8000-000000000001',
    card: '10000000-0000-4000-8000-000000000002',
    usdCard: '10000000-0000-4000-8000-000000000003',
    deposit: '10000000-0000-4000-8000-000000000004',
    loan: '10000000-0000-4000-8000-000000000005',
    debt: '10000000-0000-4000-8000-000000000006',
  },
  tag: {
    food: '20000000-0000-4000-8000-000000000001',
    groceries: '20000000-0000-4000-8000-000000000002',
    cafe: '20000000-0000-4000-8000-000000000003',
    transport: '20000000-0000-4000-8000-000000000004',
    taxi: '20000000-0000-4000-8000-000000000005',
    fuel: '20000000-0000-4000-8000-000000000006',
    home: '20000000-0000-4000-8000-000000000007',
    rent: '20000000-0000-4000-8000-000000000008',
    utilities: '20000000-0000-4000-8000-000000000009',
    salary: '20000000-0000-4000-8000-00000000000a',
    interest: '20000000-0000-4000-8000-00000000000b',
    gifts: '20000000-0000-4000-8000-00000000000c',
  },
  merchant: {
    greenMarket: '30000000-0000-4000-8000-000000000001',
    metroCafe: '30000000-0000-4000-8000-000000000002',
    cityTaxi: '30000000-0000-4000-8000-000000000003',
    alex: '30000000-0000-4000-8000-000000000004',
    deletedShop: '30000000-0000-4000-8000-000000000009',
  },
  reminder: {
    rent: '40000000-0000-4000-8000-000000000001',
    loan: '40000000-0000-4000-8000-000000000002',
    gift: '40000000-0000-4000-8000-000000000003',
  },
  marker: {
    rentOct: '50000000-0000-4000-8000-000000000001',
    rentNov: '50000000-0000-4000-8000-000000000002',
    rentDec: '50000000-0000-4000-8000-000000000003',
    rentJan: '50000000-0000-4000-8000-000000000004',
    loanOct: '50000000-0000-4000-8000-000000000005',
    loanNov: '50000000-0000-4000-8000-000000000006',
    loanDec: '50000000-0000-4000-8000-000000000007',
    gift: '50000000-0000-4000-8000-000000000008',
  },
} as const

const A = ids.account
const T = ids.tag
const M = ids.merchant

const account = (a: Partial<Account> & Pick<Account, 'id' | 'type' | 'title' | 'instrument'>): Account => ({
  changed: at('2026-06-01'),
  user: USER,
  role: null,
  company: null,
  syncID: null,
  balance: 0,
  startBalance: 0,
  creditLimit: 0,
  inBalance: true,
  savings: false,
  enableCorrection: false,
  balanceCorrectionType: 'request',
  enableSMS: false,
  archive: false,
  private: false,
  capitalization: null,
  percent: null,
  startDate: null,
  endDateOffset: null,
  endDateOffsetInterval: null,
  payoffStep: null,
  payoffInterval: null,
  ...a,
})

const tag = (id: string, title: string, parent: string | null, income = false): Tag => ({
  id,
  changed: at('2026-06-01'),
  user: USER,
  title,
  parent,
  icon: null,
  picture: null,
  color: income ? 0xff2e7d32 : 0xff1565c0,
  showIncome: income,
  showOutcome: !income,
  budgetIncome: income,
  budgetOutcome: !income,
  required: null,
  archive: false,
  staticId: null,
})

/** Expense: one account on both legs, income 0. */
const expense = (n: number, date: IsoDate, accountId: string, instrument: number, outcome: number, tags: string[] | null, more: Partial<Transaction> = {}) =>
  tx(n, date, { incomeAccount: accountId, outcomeAccount: accountId, incomeInstrument: instrument, outcomeInstrument: instrument, income: 0, outcome, tag: tags, ...more })

/** Income: one account on both legs, outcome 0. */
const income = (n: number, date: IsoDate, accountId: string, instrument: number, amount: number, tags: string[] | null, more: Partial<Transaction> = {}) =>
  tx(n, date, { incomeAccount: accountId, outcomeAccount: accountId, incomeInstrument: instrument, outcomeInstrument: instrument, income: amount, outcome: 0, tag: tags, ...more })

/** Transfer (also debt and loan operations): two accounts, both amounts positive. */
const transfer = (n: number, date: IsoDate, from: string, fromInstrument: number, outcome: number, to: string, toInstrument: number, amount: number, more: Partial<Transaction> = {}) =>
  tx(n, date, { outcomeAccount: from, outcomeInstrument: fromInstrument, outcome, incomeAccount: to, incomeInstrument: toInstrument, income: amount, tag: null, ...more })

function tx(n: number, date: IsoDate, legs: Partial<Transaction>): Transaction {
  return {
    id: `60000000-0000-4000-8000-${String(n).padStart(12, '0')}`,
    changed: at(date) + 60,
    created: at(date),
    user: USER,
    deleted: false,
    hold: null,
    viewed: true,
    source: null,
    qrCode: null,
    incomeBankID: null,
    outcomeBankID: null,
    incomeInstrument: KZT,
    incomeAccount: A.card,
    income: 0,
    outcomeInstrument: KZT,
    outcomeAccount: A.card,
    outcome: 0,
    tag: null,
    merchant: null,
    payee: null,
    originalPayee: null,
    comment: null,
    date,
    mcc: null,
    reminderMarker: null,
    opIncome: null,
    opIncomeInstrument: null,
    opOutcome: null,
    opOutcomeInstrument: null,
    latitude: null,
    longitude: null,
    ...legs,
  }
}

type Legs = Omit<ReminderMarker, 'id' | 'changed' | 'user' | 'date' | 'reminder' | 'state' | 'notify' | 'isForecast'>

const rent: Legs = { incomeAccount: A.card, outcomeAccount: A.card, incomeInstrument: KZT, outcomeInstrument: KZT, income: 0, outcome: 180000, tag: [T.rent], merchant: null, payee: 'Landlord', comment: null }
const loanPayment: Legs = { incomeAccount: A.loan, outcomeAccount: A.card, incomeInstrument: KZT, outcomeInstrument: KZT, income: 25000, outcome: 25000, tag: null, merchant: null, payee: null, comment: 'Loan payment' }
const gift: Legs = { incomeAccount: A.wallet, outcomeAccount: A.wallet, incomeInstrument: KZT, outcomeInstrument: KZT, income: 0, outcome: 25000, tag: [T.gifts], merchant: null, payee: null, comment: 'Birthday gift' }

const reminders: Reminder[] = [
  { id: ids.reminder.rent, changed: at('2026-10-01'), user: USER, ...rent, interval: 'month', step: 1, points: [0], startDate: '2026-10-05', endDate: null, notify: true },
  { id: ids.reminder.loan, changed: at('2026-10-01'), user: USER, ...loanPayment, interval: 'month', step: 1, points: [0], startDate: '2026-10-15', endDate: '2028-06-15', notify: false },
  // one-off: interval null, step 0, points [0], endDate = startDate
  { id: ids.reminder.gift, changed: at('2026-11-20'), user: USER, ...gift, interval: null, step: 0, points: [0], startDate: '2026-12-20', endDate: '2026-12-20', notify: true },
]

const marker = (id: string, reminder: string, legs: Legs, date: IsoDate, state: ReminderMarker['state']): ReminderMarker => ({
  id, changed: at('2026-10-01'), user: USER, ...legs, date, reminder, state, notify: false, isForecast: false,
})

const markers: ReminderMarker[] = [
  marker(ids.marker.rentOct, ids.reminder.rent, rent, '2026-10-05', 'processed'),
  marker(ids.marker.rentNov, ids.reminder.rent, rent, '2026-11-05', 'processed'),
  marker(ids.marker.rentDec, ids.reminder.rent, rent, '2026-12-05', 'planned'),
  marker(ids.marker.rentJan, ids.reminder.rent, rent, '2027-01-05', 'deleted'), // skipped occurrence
  marker(ids.marker.loanOct, ids.reminder.loan, loanPayment, '2026-10-15', 'processed'),
  marker(ids.marker.loanNov, ids.reminder.loan, loanPayment, '2026-11-15', 'processed'),
  marker(ids.marker.loanDec, ids.reminder.loan, loanPayment, '2026-12-15', 'planned'),
  marker(ids.marker.gift, ids.reminder.gift, gift, '2026-12-20', 'planned'),
]

const transactions: Transaction[] = [
  transfer(1, '2026-06-15', A.loan, KZT, 400000, A.card, KZT, 400000, { comment: 'Loan disbursement' }),
  transfer(2, '2026-09-01', A.card, KZT, 500000, A.deposit, KZT, 500000, { comment: 'Deposit opening' }),
  income(3, '2026-10-01', A.deposit, KZT, 6041.67, [T.interest]),
  expense(4, '2026-10-05', A.card, KZT, 180000, [T.rent], { payee: 'Landlord', reminderMarker: ids.marker.rentOct }),
  expense(5, '2026-10-07', A.card, KZT, 12450.5, [T.groceries], { merchant: M.greenMarket, payee: 'Green Market', originalPayee: 'GREEN MARKET 015', mcc: 5411, source: 'plugin', outcomeBankID: 'op-1001' }),
  income(6, '2026-10-10', A.card, KZT, 650000, [T.salary], { payee: 'Employer LLP' }),
  expense(7, '2026-10-12', A.wallet, KZT, 3200, [T.cafe], { merchant: M.metroCafe, payee: 'Metro Cafe' }),
  transfer(8, '2026-10-15', A.card, KZT, 30000, A.wallet, KZT, 30000, { comment: 'ATM' }),
  transfer(9, '2026-10-15', A.card, KZT, 25000, A.loan, KZT, 25000, { comment: 'Loan payment', reminderMarker: ids.marker.loanOct }),
  // cross-currency transfer: each leg in its own account currency
  transfer(10, '2026-10-20', A.card, KZT, 49500, A.usdCard, USD, 100),
  // card payment in EUR from a KZT card: outcome in KZT, opOutcome in EUR
  expense(11, '2026-10-22', A.card, KZT, 5940.25, [T.cafe], { opOutcome: 12, opOutcomeInstrument: EUR, comment: 'Dinner abroad' }),
  // lent to Alex: cash -> debt account
  transfer(12, '2026-10-25', A.wallet, KZT, 15000, A.debt, KZT, 15000, { merchant: M.alex, payee: 'Alex' }),
  expense(13, '2026-11-05', A.card, KZT, 180000, [T.rent], { payee: 'Landlord', reminderMarker: ids.marker.rentNov }),
  expense(14, '2026-11-08', A.card, KZT, 9870, [T.groceries], { merchant: M.greenMarket, payee: 'Green Market' }),
  income(15, '2026-11-10', A.card, KZT, 650000, [T.salary], { payee: 'Employer LLP' }),
  expense(16, '2026-11-12', A.card, KZT, 2350, [T.taxi], { merchant: M.cityTaxi, payee: 'City Taxi' }),
  expense(17, '2026-11-14', A.usdCard, USD, 18.99, [T.utilities], { comment: 'Cloud storage' }),
  // several tags: the first one is the main category
  expense(18, '2026-11-18', A.wallet, KZT, 4500, [T.groceries, T.gifts]),
  // Alex paid back part: debt account -> cash
  transfer(19, '2026-11-20', A.debt, KZT, 10000, A.wallet, KZT, 10000, { merchant: M.alex, payee: 'Alex' }),
  // soft-deleted: ignored by balances and reports
  expense(20, '2026-11-22', A.card, KZT, 7777, [T.cafe], { deleted: true }),
  income(21, '2026-11-01', A.deposit, KZT, 6114.25, [T.interest]),
  transfer(22, '2026-11-15', A.card, KZT, 25000, A.loan, KZT, 25000, { comment: 'Loan payment', reminderMarker: ids.marker.loanNov }),
  // bank import with payee only, no merchant link
  expense(23, '2026-11-25', A.card, KZT, 23456.78, [T.utilities], { payee: 'City Utilities', originalPayee: 'CITY UTIL*1234', source: 'plugin', outcomeBankID: 'op-1002', hold: false }),
]

const budget = (date: IsoDate, tagId: string, outcome: number, outcomeLock: boolean, income = 0): Budget => ({
  changed: at(date), user: USER, tag: tagId, date, income, incomeLock: income > 0, outcome, outcomeLock, isIncomeForecast: false, isOutcomeForecast: false,
})

const budgets: Budget[] = (['2026-10-01', '2026-11-01'] as const).flatMap(month => [
  budget(month, T.groceries, 60000, true),
  budget(month, T.cafe, 20000, true),
  budget(month, T.rent, 0, false), // unlocked: the plan comes from the rent reminder markers
  budget(month, T.salary, 0, false, 650000),
])

export const diffFull = {
  serverTimestamp: at('2026-11-30'),
  instrument: [
    { id: USD, changed: at('2026-11-29'), title: 'US Dollar', shortTitle: 'USD', symbol: '$', rate: 80.5 },
    { id: RUB, changed: at('2026-11-29'), title: 'Russian Ruble', shortTitle: 'RUB', symbol: '₽', rate: 1 },
    { id: EUR, changed: at('2026-11-29'), title: 'Euro', shortTitle: 'EUR', symbol: '€', rate: 93.2 },
    { id: KZT, changed: at('2026-11-29'), title: 'Kazakhstani Tenge', shortTitle: 'KZT', symbol: '₸', rate: 0.1612 },
  ],
  country: [
    { id: 1, title: 'Kazakhstan', currency: KZT, domain: 'kz' },
    { id: 2, title: 'Russia', currency: RUB, domain: null },
  ],
  company: [
    { id: 9001, changed: at('2026-01-10'), title: 'Steppe Bank', fullTitle: 'Steppe Bank JSC', www: 'steppe.example', country: 1, countryCode: 'KZ', deleted: false },
    { id: 9002, changed: at('2026-01-10'), title: 'Altyn Digital', fullTitle: null, www: 'altyn.example', country: 1, countryCode: 'KZ', deleted: false },
  ],
  user: [
    {
      id: USER, changed: at('2026-06-01'), login: null, email: 'user@example.com', currency: KZT, parent: null, country: 1, countryCode: 'KZ',
      monthStartDay: 1, isForecastEnabled: true, planBalanceMode: 'excludeOpeningBalance', planSettings: '["includeOpeningBalance"]',
      paidTill: at('2027-06-01'), subscription: '1MonthSubscription', subscriptionRenewalDate: null,
    },
  ],
  account: [
    account({ id: A.wallet, type: 'cash', title: 'Wallet', instrument: KZT, startBalance: 20000, balance: 37300 }),
    account({ id: A.card, type: 'ccard', title: 'Steppe Card', instrument: KZT, company: 9001, syncID: ['4821'], startBalance: 150000, balance: 806432.47, enableSMS: true }),
    account({ id: A.usdCard, type: 'ccard', title: 'Altyn USD', instrument: USD, company: 9002, syncID: ['7310'], startBalance: 300, balance: 381.01 }),
    account({
      id: A.deposit, type: 'deposit', title: 'Steppe Deposit', instrument: KZT, company: 9001, inBalance: false, savings: true,
      startBalance: 500000, balance: 512155.92, capitalization: true, percent: 14.5, startDate: '2026-09-01',
      endDateOffset: 12, endDateOffsetInterval: 'month', payoffInterval: 'month', payoffStep: 1,
    }),
    account({
      id: A.loan, type: 'loan', title: 'Altyn Loan', instrument: KZT, company: 9002, inBalance: false,
      startBalance: 400000, balance: -350000, capitalization: true, percent: 21.9, startDate: '2026-06-15',
      endDateOffset: 24, endDateOffsetInterval: 'month', payoffInterval: 'month', payoffStep: 1,
    }),
    // the single system debt account; its instrument is the user's main currency
    account({ id: A.debt, type: 'debt', title: 'Debts', instrument: KZT, inBalance: false, balance: 5000 }),
  ],
  tag: [
    tag(T.food, 'Food', null),
    tag(T.groceries, 'Groceries', T.food),
    tag(T.cafe, 'Cafe', T.food),
    tag(T.transport, 'Transport', null),
    tag(T.taxi, 'Taxi', T.transport),
    tag(T.fuel, 'Fuel', T.transport),
    tag(T.home, 'Home', null),
    tag(T.rent, 'Rent', T.home),
    tag(T.utilities, 'Utilities', T.home),
    tag(T.salary, 'Salary', null, true),
    tag(T.interest, 'Interest', null, true),
    tag(T.gifts, 'Gifts', null),
  ],
  merchant: [
    { id: M.greenMarket, changed: at('2026-06-01'), user: USER, title: 'Green Market', mcc: null },
    { id: M.metroCafe, changed: at('2026-06-01'), user: USER, title: 'Metro Cafe', mcc: null },
    { id: M.cityTaxi, changed: at('2026-06-01'), user: USER, title: 'City Taxi', mcc: null },
    { id: M.alex, changed: at('2026-06-01'), user: USER, title: 'Alex', mcc: null },
  ],
  budget: budgets,
  reminder: reminders,
  reminderMarker: markers,
  transaction: transactions,
  deletion: [{ id: M.deletedShop, object: 'merchant', user: USER, stamp: at('2026-11-28') }],
} satisfies DiffResponse
