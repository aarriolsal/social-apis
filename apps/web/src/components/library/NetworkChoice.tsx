import { networkById } from '../../networks/registry'
import { MultiSelect } from '../Choice'
import { t } from '../../lib/i18n'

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
    label={t('feedFilters.networks')}
    options={networks.map((id) => ({ value: id, label: networkById(id)?.name ?? id }))}
    values={values}
    searchable={false}
    onChange={onChange}
  />
)
