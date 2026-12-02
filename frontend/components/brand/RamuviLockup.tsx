import { BRAND } from "@/lib/brand";

function MarcoGeometry() {
  return <>
    <path fill="currentColor" d="M13.5 50H30.5V84H13.5ZM13.5 50A41.5 41.5 0 0 1 55 8.5L55 25.5A24.5 24.5 0 0 0 30.5 50ZM55 8.5H59V25.5H55Z"/>
    <path fill="var(--theme-marco-mark)" d="M82 7.5L97 22.5L82 37.5L67 22.5Z"/>
  </>;
}

/** Compact mark, never a second wordmark or an environment badge. */
export function RamuviBrandSymbol({ className }: { className?: string }) {
  return <svg className={className} viewBox="-0.75 -8.75 112 112" aria-hidden="true" focusable="false"><MarcoGeometry /></svg>;
}

type Props = { environment: "teach" | "learn"; className?: string };

/** C4.3 lockup: the symbol, wordmark and environment are one vector signature.
 * Geometry from the approved brand direction in Iteration 3, s-base.js.
 * No external font, image request or separate environment badge. */
export default function RamuviLockup({ environment, className }: Props) {
  return (
    <svg className={className} viewBox={environment === "teach" ? "3.5 -2.5 744.84 96.5" : "3.5 -2.5 705.83 96.5"} role="img" aria-label={BRAND[environment]} focusable="false">
      <MarcoGeometry />
      <g transform="translate(123 16.14) scale(1.7)" fill="currentColor">
        <path d="M0 26H8V40H0ZM0 26A14 14 0 0 1 14 12L14 20A6 6 0 0 0 8 26ZM14 12H20V20H14Z"/>
        <path transform="translate(24 0)" d="M0 26A14 14 0 1 1 28 26A14 14 0 1 1 0 26ZM8 26A6 6 0 1 0 20 26A6 6 0 1 0 8 26ZM20 12H28V40H20Z"/>
        <path transform="translate(59 0)" d="M0 26H8V40H0ZM0 26A14 14 0 0 1 28 26L20 26A6 6 0 0 0 8 26ZM20 26H28V40H20ZM20 26A14 14 0 0 1 48 26L40 26A6 6 0 0 0 28 26ZM40 26H48V40H40Z"/>
        <path transform="translate(114 0)" d="M0 12H8V26H0ZM28 26A14 14 0 0 1 0 26L8 26A6 6 0 0 0 20 26ZM20 12H28V40H20Z"/>
        <path transform="translate(147 0)" d="M0 12L8.69 12L15.34 27.73L22 12L30.69 12L18.84 40L11.85 40Z"/>
        <path transform="translate(183.69 0)" d="M0 16H8V40H0Z"/>
        <path fill="var(--theme-marco-mark)" transform="translate(183.69 0)" d="M4 -2L10 4L4 10L-2 4Z"/>
      </g>
      <g transform="translate(482.18 16.14) scale(1.7)" fill="var(--ds-text-secondary)">
        {environment === "teach" ? <>
          <path d="M5 2H11V40H5ZM0 12H19V17.1H0Z"/>
          <path transform="translate(26 0)" d="M22.96 34.36A13 13 0 1 1 26 26L20 26A7 7 0 1 0 18.36 30.5ZM0 23.45H26V28.55H0Z"/>
          <path transform="translate(59 0)" d="M0 26A13 13 0 1 1 26 26A13 13 0 1 1 0 26ZM6 26A7 7 0 1 0 20 26A7 7 0 1 0 6 26ZM20 12H26V40H20Z"/>
          <path transform="translate(92 0)" d="M22.96 34.36A13 13 0 1 1 22.96 17.64L18.36 21.5A7 7 0 1 0 18.36 30.5Z"/>
          <path transform="translate(125 0)" d="M0 0H6V40H0ZM0 26A13 13 0 0 1 26 26L20 26A7 7 0 0 0 6 26ZM20 26H26V40H20Z"/>
        </> : <>
          <path d="M0 0H6V40H0Z"/>
          <path transform="translate(13 0)" d="M22.96 34.36A13 13 0 1 1 26 26L20 26A7 7 0 1 0 18.36 30.5ZM0 23.45H26V28.55H0Z"/>
          <path transform="translate(46 0)" d="M0 26A13 13 0 1 1 26 26A13 13 0 1 1 0 26ZM6 26A7 7 0 1 0 20 26A7 7 0 1 0 6 26ZM20 12H26V40H20Z"/>
          <path transform="translate(79 0)" d="M0 26H6V40H0ZM0 26A13 13 0 0 1 13 13L13 19A7 7 0 0 0 6 26ZM13 13H19V19H13Z"/>
          <path transform="translate(102 0)" d="M0 26H6V40H0ZM0 26A13 13 0 0 1 26 26L20 26A7 7 0 0 0 6 26ZM20 26H26V40H20Z"/>
        </>}
      </g>
    </svg>
  );
}
