import { useLayer } from '@/app/ui-state'
import { NewJob } from './NewJob'
import { BookDialog, CallDialog, ConfirmDialog, LoseDialog, PlanDialog } from './SmallDialogs'
import { InvoiceEditor, QuoteEditor } from './MoneyDialogs'
import { CustomerDialog, EquipmentDialog } from './CustomerDialogs'
import { MessageDialog } from './MessageDialog'
import { Palette } from './Palette'
import { OrderDialog, PartDialog } from './StockDialogs'
import { SendBackDialog, ShortcutsDialog } from './OfficeDialogs'

/** Every dialog opens from here, so any page can raise any of them. */
export function Layers() {
  const layer = useLayer((s) => s.layer)
  switch (layer?.type) {
    case 'newJob': return <NewJob customerId={layer.customerId} draft={layer.draft} />
    case 'call': return <CallDialog {...layer} />
    case 'quote': return <QuoteEditor {...layer} />
    case 'invoice': return <InvoiceEditor number={layer.number} />
    case 'customer': return <CustomerDialog id={layer.id} />
    case 'equipment': return <EquipmentDialog {...layer} />
    case 'book': return <BookDialog jobId={layer.jobId} />
    case 'visit': return <BookDialog customerId={layer.customerId} />
    case 'plan': return <PlanDialog customerId={layer.customerId} />
    case 'lose': return <LoseDialog number={layer.number} />
    case 'confirm': return <ConfirmDialog {...layer} />
    case 'part': return <PartDialog id={layer.id} />
    case 'order': return <OrderDialog {...layer} />
    case 'message': return <MessageDialog {...layer} />
    case 'sendBack': return <SendBackDialog {...layer} />
    case 'shortcuts': return <ShortcutsDialog />
    case 'palette': return <Palette />
    default: return null
  }
}
