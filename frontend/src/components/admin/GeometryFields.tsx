import { type SectionGeometryInput } from '@houseful/shared';

function Num({
  label,
  value,
  onChange,
  step = 1,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  step?: number;
}) {
  return (
    <label className="flex flex-col gap-1 text-xs font-semibold text-ink-2">
      {label}
      <input
        type="number"
        step={step}
        value={Number.isFinite(value) ? value : ''}
        onChange={(e) => onChange(Number(e.target.value))}
        className="h-9 w-full rounded-md border border-line-strong bg-surface px-2 font-mono text-sm text-ink tabular"
      />
    </label>
  );
}

export const rowsDefaults: SectionGeometryInput = {
  kind: 'rows',
  x: -110,
  y: 0,
  rows: 5,
  seatsPerRow: 10,
  rotation: 0,
  curve: 0,
};

export const arcDefaults: SectionGeometryInput = {
  kind: 'arc',
  cx: 0,
  cy: 0,
  radius: 300,
  startAngle: 60,
  endAngle: 120,
  rows: 6,
};

export function GeometryFields({
  g,
  onChange,
}: {
  g: SectionGeometryInput;
  onChange: (g: SectionGeometryInput) => void;
}) {
  if (g.kind === 'rows') {
    const set = (k: keyof typeof g) => (v: number) => onChange({ ...g, [k]: v });
    return (
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
        <Num label="X" value={g.x} onChange={set('x')} step={10} />
        <Num label="Y" value={g.y} onChange={set('y')} step={10} />
        <Num label="Rows" value={g.rows} onChange={set('rows')} />
        <Num label="Seats/row" value={g.seatsPerRow} onChange={set('seatsPerRow')} />
        <Num label="Rotate °" value={g.rotation} onChange={set('rotation')} step={2} />
        <Num label="Curve" value={g.curve} onChange={set('curve')} step={2} />
      </div>
    );
  }
  const set = (k: keyof typeof g) => (v: number) => onChange({ ...g, [k]: v });
  return (
    <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
      <Num label="Centre X" value={g.cx} onChange={set('cx')} step={10} />
      <Num label="Centre Y" value={g.cy} onChange={set('cy')} step={10} />
      <Num label="Radius" value={g.radius} onChange={set('radius')} step={10} />
      <Num label="Start °" value={g.startAngle} onChange={set('startAngle')} step={5} />
      <Num label="End °" value={g.endAngle} onChange={set('endAngle')} step={5} />
      <Num label="Rows" value={g.rows} onChange={set('rows')} />
    </div>
  );
}
