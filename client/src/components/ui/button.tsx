import type { ComponentProps } from 'react';

// Figma component "Button". Its description: Primary = one per view; Secondary for
// alternatives; Ghost for low-emphasis. `inverse` is the white button on dark panels.
const VARIANTS = {
  primary: 'bg-pen text-white hover:bg-pen/90',
  secondary: 'border border-line-strong bg-card text-ink hover:bg-sunken',
  ghost: 'text-pen hover:bg-pen-soft',
  inverse: 'bg-card text-ink hover:bg-paper',
} as const;

type ButtonProps = ComponentProps<'button'> & { variant?: keyof typeof VARIANTS };

export function Button({ variant = 'primary', className = '', type = 'button', ...props }: ButtonProps) {
  return (
    <button
      type={type}
      className={`inline-flex items-center justify-center gap-2 rounded-md py-[11px] pr-5 pl-[18px] text-label transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pen disabled:cursor-not-allowed disabled:opacity-60 ${VARIANTS[variant]} ${className}`}
      {...props}
    />
  );
}
