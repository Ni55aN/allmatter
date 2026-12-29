import { Select } from 'antd';
import type { GpuBackendKind } from '../../gpu/types';

const OPTIONS: { value: GpuBackendKind; label: string }[] = [
  { value: 'webgl2', label: 'WebGL 2' },
  { value: 'webgpu', label: 'WebGPU' }
];

export function GpuBackend(props: {
  value: GpuBackendKind;
  onChange: (kind: GpuBackendKind) => void;
}) {
  return (
    <Select
      value={props.value}
      options={OPTIONS}
      onChange={props.onChange}
      style={{ width: 140 }}
    />
  );
}