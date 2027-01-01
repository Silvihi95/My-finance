import { round, sum, type Payment } from './model.ts'

export type Line = {
  name: string
  amount: number
  id?: string
  date?: string
  account?: string
  destination?: string
  category?: string
  booked?: boolean
  note?: string
  loan?: boolean
  series?: boolean
  status?: string
  asOf?: string
  detail?: Detail | { build: () => Detail }
  gross?: number
}
export type Group = { title: string; lines: Line[] }
export type Detail = {
  action?: import('./ui.tsx').Editor
  addLoan?: string
  allocations?: Line[]
  allocationTitle?: string
  history?: Line[]
  budget?: {
    limit: number
    actual: number
    planned: number
    transferred: number
    remaining: number
    rule?: { amount: number }
    carry: number
  }
  groups: Group[]
  subtitle?: string
  note?: string
  scenario?: string
  add?: Partial<Payment>
  periods?: string[]
  target?: number
  reserveSummary?: { target: number; covered: number; gap: number; shortfall: number }
  unit?: 'count'
  readOnly?: boolean
  editAccount?: string
  unconfigured?: boolean
  divisor?: number
  floor?: number
}
export function subtotal(lines: Line[]) {
  return sum(lines, (line) => line.amount)
}
export function total(detail: Detail) {
  const result = round(sum(detail.groups, (g) => subtotal(g.lines)) / (detail.divisor ?? 1))
  return detail.floor === undefined ? result : Math.max(detail.floor, result)
}
export const line = (name: string, amount: number, fields: Partial<Line> = {}): Line => ({
  name,
  amount,
  ...fields,
})
export const group = (title: string, lines: Line[]): Group => ({ title, lines })
export const signed = (entries: Line[], sign: number) =>
  entries.map((e) => ({ ...e, amount: round(e.amount * sign) }))
