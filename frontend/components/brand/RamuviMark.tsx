type Props = {
  /** Rendered size in CSS pixels. */
  size?: number;
  className?: string;
};

/**
 * v0.14 (C4.3): the Ramuvi "Marco" symbol, small-size geometry. The arc follows
 * the surrounding text color (carbono on light, marfim on dark); the diamond uses
 * the marco token. Same drawing as the favicon and PWA icons (public/icons).
 * Decorative: the visible or accessible name of the surrounding link carries the brand.
 */
export default function RamuviMark({ size = 36, className }: Props) {
  return (
    <svg className={className} width={size} height={size} viewBox="-3.5 -12 118 118" aria-hidden="true" focusable="false">
      <path fill="currentColor" d="M12 50H32V86H12ZM12 50A43 43 0 0 1 55 7L55 27A23 23 0 0 0 32 50ZM55 7H58V27H55Z" />
      <path fill="var(--ds-marco-mark, #a87a1e)" d="M82 5L99 22L82 39L65 22Z" />
    </svg>
  );
}
