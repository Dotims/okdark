import type { ComponentProps } from 'react';

type Props = ComponentProps<'button'> & {
  /** Plain without it. solid: stands on a surface of its own. lit: the one thing to do now. */
  tone?: 'solid' | 'lit' | undefined;
};

export function Button({ tone, className, ...props }: Props) {
  const names = ['btn', tone, className].filter(Boolean).join(' ');
  return <button type="button" className={names} {...props} />;
}
