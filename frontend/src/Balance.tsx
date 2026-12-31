import { useCountUp } from './motion'
import { rupiah } from './rupiah'

export default function Balance({ amount }: { amount: number }) {
  return <>{rupiah(useCountUp(amount))}</>
}
