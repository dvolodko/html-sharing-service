/** "+" drawn as an icon, so it lines up with the button text (the glyph sits off-centre in most fonts). */
export function PlusIcon({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true" className="shrink-0">
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}
