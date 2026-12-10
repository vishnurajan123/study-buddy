// A Figma icon used as a CSS mask: the SVG supplies only the shape, and the colour comes from the
// text colour (bg-current), so one file serves every state: grey, blue when active, red, faded.
// (The SVGs exported from Figma have their colours baked in, some mixing ink and grey strokes,
// which a plain <img> would show as-is.) Decorative: hidden from screen readers.
export function MaskIcon({ src, className = '' }: { src: string; className?: string }) {
  const mask = `url(${src}) center / contain no-repeat`;
  return <span aria-hidden className={`size-5 shrink-0 bg-current ${className}`} style={{ mask, WebkitMask: mask }} />;
}
