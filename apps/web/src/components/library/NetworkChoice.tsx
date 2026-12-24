import { networkById } from '../../networks'
import { MultiSelect } from '../Choice'

// «Redes» of a filter dialog: which networks to see, by id. None marked means all of them.
export const NetworkChoice = ({
  networks,
  values,
  onChange,
}: {
  networks: string[]
  values: string[]
  onChange: (ids: string[]) => void
}) => (
  <MultiSelect
    label="Redes"
    options={networks.map((id) => ({ value: id, label: networkById(id)?.name ?? id }))}
    values={values}
    searchable={false}
    onChange={onChange}
  />
)
