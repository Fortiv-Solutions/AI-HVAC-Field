import type { Branch, Company, EquipmentType, JobType, Permission, Person, Plan, Role, Rules, Technician } from './types'

/** Everything a new company would change first lives in this file. */
export const PRODUCT = 'Callout'

export const company: Company = {
  name: 'Northwind Heating',
  phone: '(612) 555-0100',
  email: 'office@northwind.example',
  address: '210 Foundry Avenue, Minneapolis',
  termsDays: 14,
  coldDays: 5,
  labourRate: 145,
}

export const technicians: Technician[] = [
  { id: 'marcus', name: 'Marcus Reid', phone: '(612) 555-0111', email: 'marcus@northwind.example', tone: 0, active: true },
  { id: 'ana', name: 'Ana Silva', phone: '(612) 555-0112', email: 'ana@northwind.example', tone: 1, active: true },
  { id: 'joel', name: 'Joel Fischer', phone: '(612) 555-0113', email: 'joel@northwind.example', tone: 2, active: true },
  { id: 'dana', name: 'Dana Kim', phone: '(612) 555-0114', email: 'dana@northwind.example', tone: 3, active: true },
]

export const branches: Branch[] = [
  { id: 'north', name: 'Northside', address: '210 Foundry Avenue', phone: '(612) 555-0100' },
  { id: 'mid', name: 'Midtown', address: '1480 Harriet Avenue', phone: '(612) 555-0120' },
  { id: 'south', name: 'Southside', address: '77 Linden Hills Road', phone: '(612) 555-0140' },
]

export const PERMISSIONS: { id: Permission; label: string; help: string }[] = [
  { id: 'approve', label: 'Approve requests', help: 'Say yes to quotes and orders over the limit' },
  { id: 'delete', label: 'Delete records', help: 'Remove customers and jobs' },
  { id: 'reports', label: 'See reports', help: 'Revenue, team and branch figures' },
  { id: 'export', label: 'Export data', help: 'Download lists and reports' },
  { id: 'stock', label: 'Manage stock', help: 'Count, move and order parts' },
  { id: 'activity', label: 'See activity', help: 'Read the full record of changes' },
  { id: 'settings', label: 'Change settings', help: 'Prices, branches, people and roles' },
]
export const roles: Role[] = [
  { id: 'admin', name: 'Admin', permissions: PERMISSIONS.map((p) => p.id) },
  { id: 'dispatcher', name: 'Dispatcher', permissions: ['stock'] },
  { id: 'bookkeeper', name: 'Bookkeeper', permissions: ['reports', 'export', 'activity'] },
]
/** The first person is signed in when the demo starts. */
export const people: Person[] = [
  { id: 'nora', name: 'Nora Ellis', email: 'nora@northwind.example', roleId: 'admin', tone: 5 },
  { id: 'devon', name: 'Devon Hale', email: 'devon@northwind.example', roleId: 'dispatcher', tone: 2 },
  { id: 'mira', name: 'Mira Castell', email: 'mira@northwind.example', roleId: 'bookkeeper', tone: 4 },
]
export const rules: Rules = { quoteLimit: 4000, orderLimit: 1000 }

const repair = ['Confirm the fault with the customer', 'Isolate power and gas', 'Replace the failed part', 'Run a full cycle', 'Show the customer it works']
const service = ['Replace the filter', 'Clean the burners', 'Test the safety switch', 'Measure the airflow', 'Log the readings']
const install = ['Protect floors and access', 'Remove the old unit', 'Set and connect the new unit', 'Commission and test', 'Register the warranty', 'Walk the customer through it']
const inspect = ['Photograph the site', 'Check every joint and hanger', 'Measure static pressure', 'Write up what you found']

export const jobTypes: JobType[] = [
  { id: 'noheat', name: 'No heat', category: 'Repairs', price: 420, minutes: 120, checklist: repair },
  { id: 'nocool', name: 'No cooling', category: 'Repairs', price: 390, minutes: 120, checklist: repair },
  { id: 'part', name: 'Part replacement', category: 'Repairs', price: 480, minutes: 120, checklist: repair },
  { id: 'humidifier', name: 'Humidifier repair', category: 'Repairs', price: 310, minutes: 120, checklist: repair },
  { id: 'rooftop', name: 'Rooftop unit repair', category: 'Repairs', price: 1480, minutes: 120, checklist: repair },
  { id: 'tuneup', name: 'Furnace tune-up', category: 'Maintenance', price: 189, minutes: 120, checklist: service },
  { id: 'accheck', name: 'Air conditioner check', category: 'Maintenance', price: 189, minutes: 90, checklist: service },
  { id: 'boiler', name: 'Boiler service', category: 'Maintenance', price: 540, minutes: 150, checklist: service },
  { id: 'filters', name: 'Filters and belts', category: 'Maintenance', price: 640, minutes: 120, checklist: service },
  { id: 'thermostat', name: 'Thermostat swap', category: 'Installs', price: 340, minutes: 120, checklist: install },
  { id: 'furnace', name: 'New furnace', category: 'Installs', price: 5640, minutes: 420, checklist: install },
  { id: 'ac', name: 'New air conditioner', category: 'Installs', price: 6800, minutes: 420, checklist: install },
  { id: 'ductless', name: 'Ductless install', category: 'Installs', price: 6200, minutes: 210, checklist: install },
  { id: 'heater', name: 'Unit heaters', category: 'Installs', price: 7850, minutes: 480, checklist: install },
  { id: 'waterheater', name: 'New water heater', category: 'Installs', price: 1620, minutes: 240, checklist: install },
  { id: 'ducts', name: 'Duct inspection', category: 'Inspections', price: 260, minutes: 120, checklist: inspect },
  { id: 'survey', name: 'Heat loss survey', category: 'Inspections', price: 250, minutes: 90, checklist: inspect },
]

export const plans: Plan[] = [
  { id: 'annual', name: 'One visit a year', price: 169, every: 12, includes: ['Heating check each autumn', 'Filters included', '10% off repairs'] },
  { id: 'twice', name: 'Two visits a year', price: 298, every: 6, includes: ['Heating and cooling checks', 'Filters included', '15% off repairs', 'Next-day callouts'] },
  { id: 'quarterly', name: 'Commercial quarterly', price: 1180, every: 3, includes: ['Four visits a year', 'Belts and filters included', '15% off repairs', 'Same-day callouts'] },
]

/** Typical service life in years, and what to do next while it is healthy. */
export const equipmentLife: Record<EquipmentType, { life: number; next: string }> = {
  'Gas furnace': { life: 14, next: 'Tune-up in October' },
  Boiler: { life: 18, next: 'Service in September' },
  'Heat pump': { life: 13, next: 'Check in April' },
  'Air conditioner': { life: 13, next: 'Check in April' },
  'Water heater': { life: 12, next: 'Flush in March' },
  Thermostat: { life: 12, next: 'Nothing due' },
  'Rooftop unit': { life: 15, next: 'Belts in March' },
  'Exhaust fan': { life: 15, next: 'Clean in May' },
}
export const equipmentTypes = Object.keys(equipmentLife) as EquipmentType[]

/** Six lots per side: three blocks of two. null is an empty lot. Front of the map is the end. */
export const neighbourhood: (string | null)[][] = [
  ['Amara Brandt', 'Tom Becker', 'Amara Petrov', 'Rosa Klein', 'Bluebird Café', 'Kate Doyle'],
  ['Fern Street Clinic', 'Alex Dixon', 'Robin Lane', 'Lakeview Gym', 'Elm House', 'Pine Street Dental'],
  ['Nina Cooper', 'Mina Patel', null, 'Sam Wright', 'Beacon Church', 'Juniper Hotel'],
  ['Paul Stein', 'Felix Moore', 'Theo Grant', null, 'Hugo Lane', 'Omar Haddad'],
  ['Oakline Bakery', 'Aldo Ferri', 'Maple School', 'Tessa Hughes', 'Ruth Adams', 'Stone Yoga'],
  ['Rosie Tran', 'Ivy Carter', 'Corner Pharmacy', 'Caleb Osei', 'Amara Fischer', null],
]

/** Parts a kind of job usually needs, so a technician can check the van before driving. */
export const usualParts: Record<string, string[]> = {
  noheat: ['hs-90', 'fs-04', 'im-220'], nocool: ['rc-455', 'ct-40'], part: ['bm-500', 'rc-455'], rooftop: ['db-48', 'ct-40', 'rc-455'], tuneup: ['hf-1625', 'fs-04'], accheck: ['hf-1625', 'rc-455'],
  boiler: ['tc-36', 'cp-15', 'et-30'], filters: ['hf-1625', 'db-48'], thermostat: ['lt-2'], furnace: ['hf-1625'], ac: ['ct-40'], ductless: ['cn-20'], waterheater: ['et-30'],
}
