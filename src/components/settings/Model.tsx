import { Select } from 'antd';

const options = [
  {
    label: 'Cube',
    value: 'cube' as const
  },
  {
    label: 'Sphere',
    value: 'sphere' as const
  }
]
export type ModelName = (typeof options)[number]['value'];

export function Model(props: { value: ModelName; onChange: (value: ModelName) => void }) {
  return (
    <Select
      style={{ width: '100%' }}
      options={options}
      value={props.value}
      onChange={props.onChange}
    />
  )
}
