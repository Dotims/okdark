import { type CSSProperties, useId, useState } from 'react';

type Props<T extends string> = {
  label: string;
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
};

/** Radio buttons drawn as one bar. The lit part slides, its front edge first. */
export function Segmented<T extends string>({ label, options, value, onChange }: Props<T>) {
  const name = useId();
  const at = options.findIndex((option) => option.value === value);
  const [last, setLast] = useState({ at, to: 'right' });
  if (last.at !== at) setLast({ at, to: at > last.at ? 'right' : 'left' });
  return (
    <div
      className="seg"
      role="radiogroup"
      aria-label={label}
      style={{ '--n': options.length, '--at': at } as CSSProperties}
    >
      {options.map((option) => (
        <label key={option.value}>
          <input
            type="radio"
            name={name}
            checked={option.value === value}
            onChange={() => onChange(option.value)}
          />
          {option.label}
        </label>
      ))}
      <div className="lit" data-to={last.to} aria-hidden="true">
        {options.map((option) => (
          <span key={option.value}>{option.label}</span>
        ))}
      </div>
    </div>
  );
}
