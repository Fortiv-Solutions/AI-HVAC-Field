import { Link } from 'react-router'
import { Empty } from '@/ui/kit'
export default function NotFound() {
  return <Empty title="There is nothing at this address" action={<Link to="/today" className="btn btn-primary">Go to Today</Link>}>The link may be old, or the record was deleted.</Empty>
}
