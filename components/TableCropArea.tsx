'use client';

import { useEffect, useMemo, useState } from 'react';
import { DEFAULT_TABLE_CROP_RECT, clampCropRect } from '@/lib/layout';
import type { PercentRect } from '@/types';

type TableCropAreaProps = {
  image: Blob | string;
  onConfirm: (cropRect: PercentRect) => void;
  onBack: () => void;
};

export function TableCropArea({ image, onConfirm, onBack }: TableCropAreaProps) {
  const [crop, setCrop] = useState<PercentRect>(DEFAULT_TABLE_CROP_RECT);

  const imageUrl = useMemo(() => {
    if (typeof image === 'string') return image;
    return URL.createObjectURL(image);
  }, [image]);

  useEffect(() => {
    return () => {
      if (typeof image !== 'string') URL.revokeObjectURL(imageUrl);
    };
  }, [image, imageUrl]);

  const update = (key: keyof PercentRect, value: number) => {
    setCrop((current) => clampCropRect({ ...current, [key]: value }));
  };

  return (
    <section className="card">
      <p className="step-pill">画像から読み取り</p>
      <h1>表の外枠に合わせる</h1>
      <p className="lead left">赤枠に表全体の外枠を合わせてください。次の処理では、この外枠を基準に申込冊数列だけを読み取ります。</p>

      <div className="crop-stage table-crop-stage">
        <img className="crop-image" src={imageUrl} alt="読み取り対象画像" />
        <div
          className="crop-rect table-outer-rect"
          style={{
            left: `${crop.x}%`,
            top: `${crop.y}%`,
            width: `${crop.width}%`,
            height: `${crop.height}%`,
          }}
        >
          <span>表の外枠</span>
        </div>
      </div>

      <div className="sliders">
        <RangeControl label="左" value={crop.x} max={100 - crop.width} onChange={(value) => update('x', value)} />
        <RangeControl label="上" value={crop.y} max={100 - crop.height} onChange={(value) => update('y', value)} />
        <RangeControl label="幅" value={crop.width} min={12} max={100 - crop.x} onChange={(value) => update('width', value)} />
        <RangeControl label="高さ" value={crop.height} min={12} max={100 - crop.y} onChange={(value) => update('height', value)} />
      </div>

      <div className="actions two">
        <button className="button" type="button" onClick={() => onConfirm(crop)}>この外枠で読み取る</button>
        <button className="button ghost" type="button" onClick={onBack}>戻る</button>
      </div>
    </section>
  );
}

function RangeControl({ label, value, min = 0, max = 100, onChange }: { label: string; value: number; min?: number; max?: number; onChange: (value: number) => void }) {
  const safeMax = Math.max(min, Math.round(max));
  const safeValue = Math.min(safeMax, Math.max(min, Math.round(value)));

  return (
    <label className="range-row">
      <span>{label}</span>
      <input type="range" min={min} max={safeMax} value={safeValue} onChange={(event) => onChange(Number(event.target.value))} />
      <output>{safeValue}%</output>
    </label>
  );
}
