import * as React from "react"

const MOBILE_BREAKPOINT = 768

function subscribeResize(callback: () => void) {
  const mql = window.matchMedia(`(max-width: ${MOBILE_BREAKPOINT - 1}px)`)
  mql.addEventListener("change", callback)
  return () => mql.removeEventListener("change", callback)
}

export function useIsMobile() {
  return React.useSyncExternalStore(
    subscribeResize,
    () => window.innerWidth < MOBILE_BREAKPOINT,
    () => false
  )
}
