export type Stage = 'lead' | 'quoted' | 'scheduled' | 'onsite' | 'toinvoice' | 'invoiced' | 'paid' | 'lost'
export type BuildingKind = 'house' | 'shop' | 'tall'
export type Category = 'Repairs' | 'Maintenance' | 'Installs' | 'Inspections'

export type EquipmentType =
  | 'Gas furnace' | 'Boiler' | 'Heat pump' | 'Air conditioner' | 'Water heater' | 'Thermostat'
  | 'Rooftop unit' | 'Exhaust fan'

export interface Equipment {
  id: string
  type: EquipmentType
  /** YYYY-MM */
  installed: string
  model: string
}

export interface Note { id: string; at: string; text: string; by: string }

export interface Customer {
  id: string
  name: string
  branchId: string
  kind: BuildingKind
  phone: string
  email: string
  address: string
  access: string
  since: string
  planId: string | null
  /** Next plan visit, YYYY-MM-DD */
  nextVisit: string | null
  equipment: Equipment[]
  notes: Note[]
}

export interface Line { id: string; label: string; detail?: string; amount: number }
export interface LogEntry { id: string; at: string; text: string; /** The message that went with it */ body?: string }
export interface CheckItem { id: string; label: string; done: boolean }

export interface Job {
  id: string
  customerId: string
  typeId: string
  title: string
  stage: Stage
  value: number
  techId: string | null
  /** YYYY-MM-DD */
  date: string | null
  /** Minutes from midnight */
  start: number | null
  end: number | null
  created: string
  calledAt?: string
  urgent?: boolean
  doneAt?: number
  /** Minutes behind the booked start, set while the technician is still travelling */
  lateBy?: number
  enRoute?: boolean
  checklist: CheckItem[]
  notes: Note[]
  log: LogEntry[]
  parts?: PartUse[]
}

/** Someone asked for a yes. Once decided it stays on the record as the answer. */
export interface Review {
  by: string
  at: string
  note?: string
  decision?: 'approved' | 'returned'
  decidedBy?: string
  decidedAt?: string
  reason?: string
}

export interface Quote {
  number: string
  jobId: string
  lines: Line[]
  status: 'draft' | 'review' | 'sent' | 'won' | 'lost'
  review?: Review
  sent: string | null
  lastContact: string | null
  decided?: string
  signedBy?: string
}

export interface Invoice {
  number: string
  jobId: string
  lines: Line[]
  sent: string | null
  due: string | null
  paid: string | null
  lastContact: string | null
}

export interface Technician {
  id: string
  name: string
  phone: string
  email: string
  tone: number
  active: boolean
}

export interface JobType {
  id: string
  name: string
  category: Category
  price: number
  minutes: number
  checklist: string[]
}

export interface Plan {
  id: string
  name: string
  price: number
  /** Months between visits */
  every: number
  includes: string[]
}

export interface Company {
  name: string
  phone: string
  email: string
  address: string
  termsDays: number
  coldDays: number
  labourRate: number
}

export interface Branch { id: string; name: string; address: string; phone: string }

export type Permission = 'approve' | 'delete' | 'reports' | 'export' | 'stock' | 'activity' | 'settings'
export interface Role { id: string; name: string; permissions: Permission[] }
export interface Person { id: string; name: string; email: string; roleId: string; tone: number }

/** Totals above these need someone who can approve. */
export interface Rules { quoteLimit: number; orderLimit: number }

export interface Part {
  id: string
  name: string
  sku: string
  supplier: string
  cost: number
  reorderAt: number
  /** Count by place: 'warehouse' or a technician's id for their van */
  stock: Record<string, number>
}
export interface PartUse { id: string; partId: string; qty: number; cost: number; from: string }
export interface OrderLine { partId: string; qty: number; cost: number }
export interface Order {
  number: string
  supplier: string
  lines: OrderLine[]
  status: 'draft' | 'review' | 'ordered' | 'received' | 'cancelled'
  by: string
  created: string
  expected: string | null
  received?: string
  review?: Review
}

export type Area = 'Jobs' | 'Quotes' | 'Invoices' | 'Customers' | 'Stock' | 'Settings'
export interface Activity {
  id: string
  at: string
  /** Minutes from midnight */
  min: number
  by: string
  area: Area
  text: string
  detail?: string
  to?: string
  /** Repeated edits to the same thing update one entry */
  key?: string
}

export interface Workspace {
  company: Company
  customers: Customer[]
  jobs: Job[]
  quotes: Quote[]
  invoices: Invoice[]
  technicians: Technician[]
  jobTypes: JobType[]
  plans: Plan[]
  branches: Branch[]
  people: Person[]
  roles: Role[]
  rules: Rules
  parts: Part[]
  orders: Order[]
  activity: Activity[]
}
