import { setBranch } from '@/data/scope'
import { Button, Empty } from './kit'

/** A link can point at a record the chosen branch hides. Say so instead of calling it missing. */
export const OtherBranch = ({ what }: { what: string }) => <Empty title={`This ${what} belongs to another branch`} action={<Button onClick={() => setBranch('all')}>Show all branches</Button>} />
