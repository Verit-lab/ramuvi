import { INTERFACE_SYMBOLS, type InterfaceSymbolId } from "@/lib/interface-symbols";

export function InterfaceSymbol({ icon, size = 20, className }: { icon: InterfaceSymbolId; size?: number; className?: string }) {
  return <svg className={className} data-interface-symbol={icon} aria-hidden="true" focusable="false" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round"><path d={INTERFACE_SYMBOLS[icon]} /></svg>;
}
