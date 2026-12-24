import { useMemo } from 'react'
import { Boxes, CalendarDays, ChartNoAxesColumn, CircleCheck, Columns3, FileText, History, House, Receipt, ShieldCheck, Smartphone, Users, type LucideIcon } from 'lucide-react'
import { useAccess } from '@/data/access'
import { waitingRequests } from '@/data/reviews'
import { useScope } from '@/data/scope'
import { isOpenQuote, isServiceDue, isUnpaid, pipelineJobs } from '@/data/select'
import { needsOrder } from '@/data/stock'

export interface NavItem { to: string; label: string; icon: LucideIcon; /** Second key after G */ key?: string; count?: number }

/** The one list of pages. The sidebar, phone tabs, search and shortcuts all read it. */
export function useNav() {
  const w = useScope()
  const { can } = useAccess()
  const reports = can('reports'), activity = can('activity')
  return useMemo((): { title: string; items: NavItem[] }[] => [
    { title: 'Work', items: [
      { to: '/today', label: 'Today', icon: House, key: 't' },
      { to: '/pipeline', label: 'Pipeline', icon: Columns3, key: 'p', count: pipelineJobs(w.jobs).length },
      { to: '/schedule', label: 'Schedule', icon: CalendarDays, key: 's' },
    ] },
    { title: 'Money', items: [
      { to: '/quotes', label: 'Quotes', icon: FileText, key: 'q', count: w.quotes.filter(isOpenQuote).length },
      { to: '/invoices', label: 'Invoices', icon: Receipt, key: 'i', count: w.invoices.filter(isUnpaid).length },
      { to: '/approvals', label: 'Approvals', icon: CircleCheck, key: 'a', count: waitingRequests(w).length },
      ...(reports ? [{ to: '/reports', label: 'Reports', icon: ChartNoAxesColumn, key: 'r' }] : []),
    ] },
    { title: 'People', items: [
      { to: '/customers', label: 'Customers', icon: Users, key: 'c' },
      { to: '/plans', label: 'Service plans', icon: ShieldCheck, key: 'v', count: w.customers.filter(isServiceDue).length },
      { to: '/technician', label: 'Technician view', icon: Smartphone, key: 'w' },
    ] },
    { title: 'Operations', items: [
      { to: '/stock', label: 'Parts and stock', icon: Boxes, key: 'k', count: needsOrder(w).length },
      ...(activity ? [{ to: '/activity', label: 'Activity', icon: History, key: 'l' }] : []),
    ] },
  ], [w, reports, activity])
}
