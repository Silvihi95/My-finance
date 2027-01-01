import { netSale, type Plan, type Payment, type Data } from './model.ts'
import { checkLinks } from './storage.ts'

export function transferTarget(plan: Plan, payment: Payment) {
  if (!['Rücklage', 'Umbuchung', 'Entnahme'].includes(payment.type)) return ''
  return (
    payment.destination ||
    (payment.type === 'Rücklage' ? plan.pots.find((p) => p.id === payment.pot)?.account : '') ||
    ''
  )
}

export function needsAssignment(plan: Plan, payment: Payment) {
  return (
    (!payment.account && !payment.funding.length) ||
    (['Rücklage', 'Entnahme', 'Umbuchung'].includes(payment.type) && !transferTarget(plan, payment))
  )
}

// Only called on the editor's draft after the user selects a replacement bank.
export function moveBankLinks(plan: Plan, from: string, to: string, data?: Data) {
  const bank = plan.assets.find((a) => a.id === to && a.type === 'Guthaben')
  if (!bank) throw Error('Bitte ein Bankkonto auswählen.')
  const replace = (id: string) => (id === from ? to : id)
  const linked = [
    ...plan.assets,
    ...plan.loans,
    ...plan.jobs,
    ...plan.retirement,
    ...plan.pots,
    ...plan.payments,
    ...plan.loans.flatMap((l) => l.redirect),
    ...plan.spending.rules,
    ...plan.payments.flatMap((p) => p.shares),
    ...(data ? [...data.cars, ...data.purchases, ...data.purchases.flatMap((p) => p.sources)] : []),
  ]
  for (const entry of linked) entry.account = replace(entry.account)
  for (const p of plan.pots) {
    p.sourceAccount = replace(p.sourceAccount)
    if (p.additionalAccounts)
      p.additionalAccounts = [...new Set(p.additionalAccounts.map(replace))].filter((id) => id !== p.account)
  }
  for (const p of plan.payments) {
    if (p.allocation === 'Konto' || ['Umbuchung', 'Entnahme', 'Rücklage'].includes(p.type))
      p.destination = replace(p.destination)
    for (const part of p.funding) if ('account' in part) part.account = replace(part.account)
    if (p.account === to && p.date < bank.date)
      throw Error('Der Stichtag des neuen Kontos liegt nach einer verknüpften Buchung.')
  }
  plan.defaultAccount = replace(plan.defaultAccount)
  plan.businessAccount = replace(plan.businessAccount)
  checkLinks(plan)
}

export function unassigned(plan: Plan) {
  const payments = plan.payments.flatMap((p) => {
    if (!needsAssignment(plan, p)) return []
    const needsTarget = ['Rücklage', 'Entnahme', 'Umbuchung'].includes(p.type) && !transferTarget(plan, p)
    return [
      {
        ...p,
        kind: 'payments' as const,
        needsTarget,
        detail: [p.type, p.category, p.interval, p.end && 'bis ' + p.end].filter(Boolean).join(' · '),
      },
    ]
  })
  const jobs = plan.jobs
    .filter((j) => !j.account)
    .map((j) => ({ ...j, kind: 'jobs' as const, detail: 'Nebengewerbe · ' + j.type, needsTarget: false }))
  const loans = plan.loans
    .filter((l) => !l.account)
    .map((l) => ({ ...l, kind: 'loans' as const, detail: 'Kredit · alle Raten', needsTarget: false }))
  const sales = plan.assets
    .filter((a) => !a.account && a.end && a.sale)
    .map((a) => ({
      ...a,
      kind: 'assets' as const,
      date: a.end,
      amount: netSale(a),
      detail: 'Verkauf',
      needsTarget: false,
    }))
  const pensions = plan.retirement
    .filter((p) => !p.account && (p.monthly || p.pension || p.payout || p.changes.length))
    .map((p) => ({
      ...p,
      kind: 'retirement' as const,
      detail: 'Vorsorge · Beiträge und Leistungen',
      needsTarget: false,
    }))
  const pots = plan.pots
    .filter((p) => {
      const activeRate = p.monthly || p.automatic || p.changes.some((change) => change.monthly > 0)
      return (!p.account && p.amount) || (activeRate && (!p.account || !p.sourceAccount))
    })
    .map((p) => ({
      ...p,
      kind: 'pots' as const,
      date: p.start,
      detail: 'Spartopf',
      needsTarget: !p.account,
      account: p.sourceAccount,
    }))
  return [...payments, ...jobs, ...loans, ...sales, ...pensions, ...pots].sort((a, b) =>
    b.date.localeCompare(a.date),
  )
}

export function assignAccounts(plan: Plan, ids: string[], account: string, target: string) {
  const next = structuredClone(plan)
  const selectedIds = new Set(ids)
  const selected = unassigned(next).filter((entry) => selectedIds.has(entry.id))
  if (!selected.length || selected.length !== ids.length) throw Error('Bitte die Auswahl prüfen.')
  for (const entry of selected) {
    if (entry.kind === 'pots') {
      const pot = next.pots.find((p) => p.id === entry.id)!
      if ((!pot.account && !target) || (!pot.sourceAccount && !account))
        throw Error('Bitte Quell- und Zielkonto auswählen.')
      pot.account ||= target
      pot.sourceAccount ||= account
      continue
    }
    const row = next[entry.kind].find((item) => item.id === entry.id)!
    if (!row.account) row.account = account
    if (!row.account) throw Error('Bitte ein Konto auswählen.')
    if (entry.kind !== 'payments') continue
    const payment = next.payments.find((p) => p.id === entry.id)!
    if (entry.needsTarget) {
      if (!target) throw Error('Bitte ein Zielkonto auswählen.')
      payment.destination = target
    }
    if (transferTarget(next, payment) === payment.account && !payment.pot)
      throw Error('Wähle für die Umbuchung zwei verschiedene Konten.')
    if (payment.pot && ['Rücklage', 'Entnahme'].includes(payment.type)) {
      const pot = next.pots.find((p) => p.id === payment.pot)!
      const linked = payment.type === 'Rücklage' ? transferTarget(next, payment) : payment.account
      if (pot.account && pot.account !== linked) throw Error('Wähle das Konto des Spartopfs.')
      pot.account = linked
      if (payment.type === 'Rücklage') pot.sourceAccount ||= payment.account
    }
  }
  checkLinks(next)
  return next
}
