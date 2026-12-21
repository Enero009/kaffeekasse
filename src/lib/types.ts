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

export type BookingType = 'kaffee' | 'tee' | 'einzahlung' | 'spende' | 'korrektur' | 'uebertrag' | 'runde'
export type Occasion = 'geburtstag' | 'einstand' | 'abschied' | 'sonstiges'

export type Booking = {
  id: string
  employee_id: string | null
  type: BookingType
  quantity: number
  amount_cents: number
  note: string | null
  occasion: Occasion | null
  round_id: string | null
  created_at: string
  reversed_at: string | null
  employees?: { first_name: string; last_name: string } | null
}

export type Round = {
  id: string
  sponsor_id: string
  day: string
  occasion: Occasion
  note: string | null
  amount_cents: number
  paid_cash: boolean
  created_at: string
  reversed_at: string | null
}

export type RoundOverview = Round & {
  sponsor_first_name: string
  sponsor_last_name: string
  kaffee_count: number
  tee_count: number
}

export type Employee = {
  id: string
  first_name: string
  last_name: string
  active: boolean
}

export type Category = 'bohnen' | 'milch' | 'zucker' | 'sonstiges'

export type Product = {
  id: string
  barcode: string | null
  name: string
  brand: string | null
  category: Category
  package_size: string | null
  image_url: string | null
  stock: number
  min_stock: number
  watched: boolean
  active: boolean
  last_price_cents: number | null
}

export type StockMovement = {
  id: string
  product_id: string
  delta: number
  reason: 'einkauf' | 'verbrauch' | 'korrektur'
  price_cents: number | null
  created_at: string
  reversed_at: string | null
  products?: { name: string } | null
}

export type OfferCategory = 'bohnen' | 'milch' | 'zucker' | 'tee' | 'sonstiges'

export type Offer = {
  id: string
  source: string
  retailer: string
  title: string
  brand: string | null
  category: OfferCategory
  price_cents: number
  old_price_cents: number | null
  unit_price: string | null
  valid_from: string | null
  valid_to: string | null
  image_url: string | null
  url: string | null
  created_at: string
}

export type Job = {
  name: 'angebote' | 'wachhalten'
  last_run_at: string | null
  last_ok_at: string | null
  last_error: string | null
  last_count: number | null
}
