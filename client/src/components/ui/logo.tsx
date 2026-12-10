// Figma component "Logo": a navy index card with a yellow highlighter stroke, plus the name.
// Drawn with divs (like the Figma layers), so it needs no image file.
export function Logo() {
  return (
    <div className="flex items-center gap-[10px]">
      <div aria-hidden className="relative size-[30px] shrink-0 overflow-hidden rounded-[8px] bg-ink">
        <div className="absolute top-[8px] left-[4px] h-[2px] w-[22px] rounded-[1px] bg-white/35" />
        <div className="absolute top-[14px] left-[4px] h-[7px] w-[22px] rounded-[2px] bg-marker" />
        <div className="absolute top-[24px] left-[4px] h-[2px] w-[22px] rounded-[1px] bg-white/35" />
      </div>
      <span className="font-heading text-h3 whitespace-nowrap">Study Buddy</span>
    </div>
  );
}
