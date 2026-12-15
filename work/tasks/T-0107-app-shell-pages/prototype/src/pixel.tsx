import { useSyncExternalStore } from "react"

// The planet, cut out of docs/brand/prism-orbit.svg (planet, back and front ring; no wordmark, no stars).
export function Planet({ className }: { className?: string }) {
  return (
    <svg viewBox="9 27 78 49" shapeRendering="crispEdges" aria-hidden className={className} style={{ imageRendering: "pixelated" }}>
      <defs><path id="ring" d="M9 59h3v-4h4v-4h6v-3h5v3h-4v4h-5v4h-3v4h14v-2h11v-3h11v-4h10v-4h9v-4h7v-4h4v-5h6v8h-4v5h-7v4h-9v4H57v4H46v4H34v3H21v1h-8v-3H9z" /></defs>
      <use href="#ring" fill="#7854ae" transform="rotate(180 48 51.5)" />
      <g transform="translate(4 1)">
        <path fill="#592e94" d="M34 26h20v4h8v4h4v8h4v17h-4v8h-4v4h-8v4H34v-4h-8v-4h-4v-8h-4V42h4v-8h4v-4h8z" />
        <path fill="#9663df" d="M34 27h20v4h8v4h4v15h-7v4h-9v4H36v-4H25v-5h-6v-7h4v-8h4v-4h7z" />
        <path fill="#d89cfa" d="M34 30h17v4h-6v4H32v4h-8v-5h4v-4h6z" />
        <path fill="#bd80ee" d="M43 42h19v4H51v4H37v-4h6zM52 66h9v3h-9z" />
      </g>
      <use href="#ring" fill="#fa8caa" />
      <path fill="#ffcfac" d="M15 63h14v-2h11v-3h11v-4h10v-4h9v-4h7v-4h4v-4h3v7h-4v4h-8v4h-9v4H53v4H42v3H31v2H15z" />
      <path fill="#9ff1ee" d="M27 66h15v-2h11v-3h10v-4h9v-4h7v2h-7v4h-9v4H53v3H42v2H27z" />
    </svg>
  )
}

export function Star({ className, fill = "#f4bafa" }: { className?: string; fill?: string }) {
  return (
    <svg viewBox="0 0 9 9" shapeRendering="crispEdges" aria-hidden className={className}>
      <path fill={fill} d="M4 0h1v3h3v1H5v1H4V4H1V3h3z M4 5h1v4H4z" />
    </svg>
  )
}

// style variant: "soft" or "arcade", kept on <html data-theme>
export type Variant = "soft" | "arcade"
const listeners = new Set<() => void>()
export const getVariant = (): Variant => (document.documentElement.dataset.theme === "arcade" ? "arcade" : "soft")
export function setVariant(v: Variant) {
  document.documentElement.dataset.theme = v
  try {
    const u = new URL(location.href)
    u.searchParams.set("theme", v)
    history.replaceState(null, "", u)
  } catch { /* an embedded preview cannot change its address; the switch still works */ }
  listeners.forEach((l) => l())
}
export const useVariant = () => useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l) }, getVariant)
