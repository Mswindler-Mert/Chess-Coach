import { createContext, useContext, useLayoutEffect, useState, type RefObject } from 'react'

/** The screens are drawn for these sizes; `u` turns one drawing unit into real pixels. */
const WIDE = { width: 1280, height: 800 }
const TALL = { width: 390, height: 700 }

export interface KidLayout {
  /** Board on the left, fox and buttons on the right. Otherwise one column. */
  wide: boolean
  u: number
  /** Size of the screen in drawing units. */
  width: number
  height: number
}

export function layoutFor(width: number, height: number): KidLayout {
  const wide = width > height * 1.1
  const base = wide ? WIDE : TALL
  const u = Math.max(0.1, Math.min(width / base.width, height / base.height))
  return { wide, u, width: width / u, height: height / u }
}

/** Board edge in real pixels: whole pixels per square, so the lines stay sharp. */
export const boardSize = ({ wide, u }: KidLayout): number =>
  Math.max(8, Math.floor(((wide ? 672 : 366) * u) / 8) * 8)

export const KidLayoutContext = createContext<KidLayout>(layoutFor(WIDE.width, WIDE.height))

export const useKidLayout = (): KidLayout => useContext(KidLayoutContext)

/** Follows the size of an element. */
export function useMeasuredLayout(ref: RefObject<HTMLElement | null>): KidLayout {
  const [layout, setLayout] = useState(() => layoutFor(window.innerWidth, window.innerHeight))
  useLayoutEffect(() => {
    const element = ref.current
    if (!element) return
    const measure = () => setLayout(layoutFor(element.clientWidth, element.clientHeight))
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [ref])
  return layout
}
