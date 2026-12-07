import { useEffect, type RefObject } from 'react'
import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'

gsap.registerPlugin(ScrollTrigger)

export { gsap, ScrollTrigger }

/** Tôn trọng prefers-reduced-motion */
export const prefersReducedMotion = (): boolean =>
  typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

/**
 * Scroll-reveal cho các element có [data-reveal].
 * Tự động hiện ngay nếu element đã nằm trong viewport (tránh bị ẩn khi chuyển tab),
 * và gắn .is-revealed vĩnh viễn để không bị mất khi re-render.
 */
export function useReveal(ref: RefObject<HTMLElement | null>, deps: unknown[] = []) {
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const targets = Array.from(el.querySelectorAll<HTMLElement>('[data-reveal]'))
    if (targets.length === 0) return

    if (prefersReducedMotion()) {
      targets.forEach((node) => node.classList.add('is-revealed'))
      return
    }

    const revealNow = (node: HTMLElement, delay = 0) => {
      if (node.classList.contains('is-revealed')) return
      gsap.to(node, {
        y: 0,
        opacity: 1,
        duration: 0.65,
        delay,
        ease: 'power3.out',
        clearProps: 'transform,opacity',
        onComplete: () => node.classList.add('is-revealed'),
      })
    }

    const ctx = gsap.context(() => {
      const vh = window.innerHeight || 900
      let visibleIdx = 0
      targets.forEach((target) => {
        if (target.classList.contains('is-revealed')) return
        const rect = target.getBoundingClientRect()
        if (rect.top < vh * 0.96) {
          revealNow(target, Math.min(visibleIdx * 0.05, 0.35))
          visibleIdx++
        } else {
          gsap.to(target, {
            y: 0,
            opacity: 1,
            duration: 0.75,
            ease: 'power3.out',
            clearProps: 'transform,opacity',
            scrollTrigger: {
              trigger: target,
              start: 'top 90%',
              once: true,
              onEnter: () => target.classList.add('is-revealed'),
            },
            onComplete: () => target.classList.add('is-revealed'),
          })
        }
      })
    }, el)

    const t = window.setTimeout(() => ScrollTrigger.refresh(), 160)

    return () => {
      window.clearTimeout(t)
      ctx.revert()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ref, ...deps])
}

/** Page transition nhẹ: fade + translate, clear transform sau khi xong để không phá position:fixed */
export function usePageEnter(ref: RefObject<HTMLElement | null>, deps: unknown[] = []) {
  useEffect(() => {
    const el = ref.current
    if (!el || prefersReducedMotion()) return
    const ctx = gsap.context(() => {
      gsap.fromTo(
        el,
        { opacity: 0, y: 14 },
        { opacity: 1, y: 0, duration: 0.45, ease: 'power3.out', clearProps: 'transform,opacity' },
      )
    }, el)
    return () => ctx.revert()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps)
}
