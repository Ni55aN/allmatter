import { Slider } from 'antd';
import { useEffect, useState } from 'react';

export function TextureSize(props: {
  min: number;
  max: number;
  value: number;
  onChange: (value: number) => void;
}) {
  const propExp = Math.round(Math.log2(Math.max(1, props.value)));
  const [draftExp, setDraftExp] = useState(propExp);

  useEffect(() => {
    setDraftExp(propExp);
  }, [propExp]);

  const commitExp = (value: number) => {
    if (!Number.isFinite(value)) return;
    const clamped = Math.min(props.max, Math.max(props.min, Math.round(value)));
    setDraftExp(clamped);
    props.onChange(2 ** clamped);
  };

  return (
    <Slider
      min={props.min}
      max={props.max}
      tooltip={{ formatter: (v) => 2 ** (v ?? props.min) }}
      value={draftExp}
      onChange={(v) => {
        if (Number.isFinite(v)) setDraftExp(v);
      }}
      onAfterChange={commitExp}
    />
  );
}
