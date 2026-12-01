import { useId, type CSSProperties } from 'react';

export function Slider({
  value,
  onChange,
  label,
  min = 0,
  max = 1,
  step = 0.01,
  valueText,
  disabled,
  className = '',
  style,
}: {
  value: number;
  onChange: (v: number) => void;
  label: string;
  min?: number;
  max?: number;
  step?: number;
  valueText?: string;
  disabled?: boolean;
  className?: string;
  style?: CSSProperties;
}) {
  const pct = ((value - min) / (max - min)) * 100;
  return (
    <input
      type="range"
      className={`slider ${className}`}
      min={min}
      max={max}
      step={step}
      value={value}
      disabled={disabled}
      aria-label={label}
      aria-valuetext={valueText ?? `${Math.round(pct)}%`}
      onChange={(e) => onChange(Number(e.currentTarget.value))}
      style={{ ...style, ['--val' as string]: `${pct}%` }}
    />
  );
}

export function Segmented<T extends string | number>({
  options,
  value,
  onChange,
  label,
  tone,
  active,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  label: string;
  /** Colour the selected segment (e.g. blue for the sleep timer) while `active`. */
  tone?: 'blue';
  active?: boolean;
}) {
  const idx = Math.max(0, options.findIndex((o) => o.value === value));
  const id = useId();
  return (
    <div className="segmented" role="radiogroup" aria-label={label} id={id} data-tone={tone} data-active={active}>
      <span
        className="segmented-thumb"
        aria-hidden="true"
        style={{
          width: `calc((100% - 6px) / ${options.length})`,
          transform: `translateX(${idx * 100}%)`,
        }}
      />
      {options.map((o, i) => (
        <button
          key={String(o.value)}
          type="button"
          role="radio"
          aria-checked={i === idx}
          tabIndex={i === idx ? 0 : -1}
          onClick={() => onChange(o.value)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
              e.preventDefault();
              const n = (i + (e.key === 'ArrowRight' ? 1 : -1) + options.length) % options.length;
              onChange(options[n].value);
              (e.currentTarget.parentElement?.querySelectorAll('button')[n] as HTMLButtonElement)?.focus();
            }
          }}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function SwitchVisual({ on }: { on: boolean }) {
  return <span className="switch" data-on={on} aria-hidden="true" />;
}
