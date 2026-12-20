export type Role = 'admin' | 'viewer'

export type Profile = {
  user_id: string
  email: string | null
  display_name: string | null
  role: Role
  created_at: string
}

export type Settings = {
  opening_cash_cents: number
  round_amount_cents: number
  tally_period: 'woche' | 'monat'
  sort_by: 'vorname' | 'nachname'
  location_zip: string
  location_city: string
}

export type EmployeeBalance = {
  employee_id: string
  first_name: string
  last_name: string
  active: boolean
  balance_cents: number
}
