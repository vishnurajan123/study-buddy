import type { ComponentProps } from 'react';

// Figma component "Button". Its description: Primary = one per view; Secondary for
// alternatives; Ghost for low-emphasis. `inverse` is the white button on dark panels, and
// `inverse-outline` the secondary one beside it.
const VARIANTS = {
  primary: 'bg-pen text-white hover:bg-pen/90',
  secondary: 'border border-line-strong bg-card text-ink hover:bg-sunken',
  ghost: 'text-pen hover:bg-pen-soft',
  inverse: 'bg-card text-ink hover:bg-paper',
  'inverse-outline': 'border border-white/35 text-white hover:bg-white/10', // the second button on a dark panel
  danger: 'bg-mark-red text-white hover:bg-mark-red/90', // destructive actions (Delete)
} as const;

export type ButtonVariant = keyof typeof VARIANTS;

// The classes on their own, so a <Link> can look like a button:
// <Link href="/documents" className={buttonClasses('secondary')}>Upload notes</Link>
export function buttonClasses(variant: ButtonVariant = 'primary', className = '') {
  return `inline-flex items-center justify-center gap-2 rounded-md py-[11px] pr-5 pl-[18px] text-label transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pen disabled:cursor-not-allowed disabled:opacity-60 ${VARIANTS[variant]} ${className}`;
}

type ButtonProps = ComponentProps<'button'> & { variant?: ButtonVariant };

export function Button({ variant = 'primary', className = '', type = 'button', ...props }: ButtonProps) {
  return <button type={type} className={buttonClasses(variant, className)} {...props} />;
}
