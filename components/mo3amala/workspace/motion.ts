"use client"

// Motion helpers for the workspace: a count-up number and a sliding indicator that follows
// the active item. CSS transitions only; reduced motion jumps straight to the end state.

import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react"

const COUNT_MS = 300

function reducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches
}

/** Counts from the previous value to `target` (from 0 on first show), ease-out, in 300ms. */
export function useCountUp(target: number): number {
  const [shown, setShown] = useState(0)
  // The value on screen, kept in a ref so a re-run effect (Strict Mode, a new target mid-count)
  // continues from where the number actually is instead of skipping the count.
  const from = useRef(0)
  useEffect(() => {
    const start = from.current
    if (start === target) return
    if (reducedMotion()) {
      from.current = target
      queueMicrotask(() => setShown(target))
      return
    }
    const t0 = performance.now()
    let frame = 0
    const tick = (now: number) => {
      const p = Math.min(1, (now - t0) / COUNT_MS)
      const eased = 1 - (1 - p) ** 3
      const value = Math.round(start + (target - start) * eased)
      from.current = value
      setShown(value)
      if (p < 1) frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [target])
  return shown
}

/**
 * Returns refs for a container and an indicator. The indicator is placed over the element in
 * the container matching `activeSelector`, and slides there on later changes. Styles are
 * written to the node directly (no re-render). The first placement does not animate.
 */
export function useSlidingIndicator<C extends HTMLElement, I extends HTMLElement>(
  activeSelector: string,
  axis: "x" | "y",
  deps: readonly unknown[]
): { container: RefObject<C | null>; indicator: RefObject<I | null> } {
  const container = useRef<C>(null)
  const indicator = useRef<I>(null)
  useLayoutEffect(() => {
    const box = container.current
    const bar = indicator.current
    if (!box || !bar) return
    const place = () => {
      const el = box.querySelector<HTMLElement>(activeSelector)
      // Measured against the container's box, not offsetTop/offsetLeft: the active element's
      // offset parent may be a positioned wrapper (a desk row's <li>), which would always read 0.
      const r = el?.getBoundingClientRect()
      const b = box.getBoundingClientRect()
      const size = r ? (axis === "x" ? r.width : r.height) : 0
      if (!r || size === 0) {
        bar.style.opacity = "0"
        bar.dataset.placed = ""
        return
      }
      const animate = bar.dataset.placed === "1"
      bar.style.transition = animate ? "" : "none"
      if (axis === "x") {
        bar.style.width = `${r.width}px`
        bar.style.transform = `translateX(${r.left - b.left}px)`
      } else {
        bar.style.height = `${r.height}px`
        bar.style.transform = `translateY(${r.top - b.top}px)`
      }
      bar.style.opacity = "1"
      if (!animate) {
        // Commit the jump, then let later moves transition.
        void bar.offsetWidth
        bar.style.transition = ""
        bar.dataset.placed = "1"
      }
    }
    place()
    // Sizes change when a drawer opens or fonts load; re-place without animating a jump from 0.
    const observer = new ResizeObserver(place)
    observer.observe(box)
    return () => observer.disconnect()
    // eslint-disable-next-line react-hooks/exhaustive-deps -- callers list what moves the active item
  }, deps)
  return { container, indicator }
}
