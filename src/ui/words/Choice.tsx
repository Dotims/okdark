import './choice.css';

type Props<T> = {
  /** What is chosen here. */
  label: string;
  name: string;
  of: readonly { value: T; label: string }[];
  value: T | null;
  onPick: (value: T) => void;
};

/** Printed words. The chosen one is underlined by hand. */
export function Choice<T extends string>({ label, name, of, value, onPick }: Props<T>) {
  return (
    <span className="choice" role="radiogroup" aria-label={label}>
      {of.map((one) => (
        <label key={one.value}>
          <input
            type="radio"
            name={name}
            checked={one.value === value}
            onChange={() => onPick(one.value)}
          />
          {one.label}
        </label>
      ))}
    </span>
  );
}

const STATES = [
  { value: 'on', label: 'on' },
  { value: 'off', label: 'off' },
] as const;

type SwitchProps = { label: string; name: string; on: boolean; onPick: (on: boolean) => void };

export const Switch = ({ on, onPick, ...rest }: SwitchProps) => (
  <Choice
    {...rest}
    of={STATES}
    value={on ? 'on' : 'off'}
    onPick={(value) => onPick(value === 'on')}
  />
);
