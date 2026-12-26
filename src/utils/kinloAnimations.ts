import { useEffect } from 'react';
import { animate } from 'motion/react';

// Prefers-reduced-motion media query check
const prefersReducedMotion = () =>
  typeof window !== 'undefined' &&
  window.matchMedia &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const canHover = () =>
  typeof window !== 'undefined' &&
  window.matchMedia &&
  window.matchMedia('(hover: hover) and (pointer: fine)').matches;

/**
 * Kinlo signature card entrance animation (`ko`)
 * Organic slight alternating rotation tilt, scale 0.96 -> 1, smooth spring ease
 */
export function animateCardsEntrance(
  elements: (Element | null)[] | NodeListOf<Element> | HTMLCollection | Element[],
  options?: { delay?: number; stagger?: number; onComplete?: () => void }
) {
  if (prefersReducedMotion()) return;
  const list = Array.from(elements).filter(Boolean) as HTMLElement[];
  if (!list.length) return;

  const isMobile = !canHover() || (typeof window !== 'undefined' && window.innerWidth < 768);
  const stagger = options?.stagger ?? (isMobile ? 0.03 : 0.05);
  const baseDelay = options?.delay ?? 0;

  const animations = list.map((el, i) => {
    const delay = baseDelay + i * stagger;
    if (isMobile) {
      return animate(
        el,
        { opacity: [0, 1], y: [16, 0] },
        { duration: 0.35, ease: 'easeOut', delay }
      );
    } else {
      const rot = i % 2 === 0 ? -2 : 2;
      return animate(
        el,
        { opacity: [0, 1], y: [32, 0], scale: [0.96, 1], rotate: [rot, 0] },
        { duration: 0.6, ease: [0.34, 1.56, 0.64, 1], delay }
      );
    }
  });

  if (options?.onComplete) {
    Promise.all(animations.map((a) => a.finished)).then(() => {
      options.onComplete?.();
    });
  }

  return animations;
}

/**
 * Kinlo button / icon spring bounce (`Io`)
 * Springs the inner SVG on click or hover
 */
export function animateIconBounce(element: Element | null) {
  if (!element || prefersReducedMotion()) return;
  const target = (element.querySelector('svg') || element) as HTMLElement;
  return animate(
    target,
    { scale: [0.72, 1.15, 1] },
    { duration: 0.5, ease: [0.34, 1.56, 0.64, 1] }
  );
}

/**
 * Kinlo interactive card hover lift (`Bo` / `[data-lift]`)
 * Translates -4px on Y smoothly
 */
export function initCardLift(container: HTMLElement | Document = document, yOffset = -4) {
  if (!canHover() || prefersReducedMotion()) return () => {};

  const elements = container.querySelectorAll<HTMLElement>('[data-lift], .kinlo-card, .kinlo-card-night');
  const cleanups: (() => void)[] = [];

  elements.forEach((el) => {
    if ((el as any).__kinloLift) return;
    (el as any).__kinloLift = true;

    let anim: any = null;
    const onEnter = () => {
      anim?.stop?.();
      anim = animate(el, { y: yOffset }, { duration: 0.4, ease: 'easeOut' });
    };

    const onLeave = () => {
      anim?.stop?.();
      anim = animate(el, { y: 0 }, { duration: 0.45, ease: 'easeOut' });
    };

    el.addEventListener('pointerenter', onEnter);
    el.addEventListener('pointerleave', onLeave);

    cleanups.push(() => {
      el.removeEventListener('pointerenter', onEnter);
      el.removeEventListener('pointerleave', onLeave);
      delete (el as any).__kinloLift;
    });
  });

  return () => cleanups.forEach((c) => c());
}

/**
 * Kinlo magnetic button hover tracking (`Ro` / `.magnetic`)
 * Follows cursor with quick spring and returns on leave
 */
export function initMagneticButtons(container: HTMLElement | Document = document) {
  if (
    typeof window === 'undefined' ||
    !window.matchMedia ||
    !window.matchMedia('(hover: hover)').matches ||
    !canHover() ||
    prefersReducedMotion()
  ) {
    return () => {};
  }

  const elements = container.querySelectorAll<HTMLElement>('.magnetic');
  const cleanups: (() => void)[] = [];

  elements.forEach((el) => {
    if ((el as any).__kinloMag) return;
    (el as any).__kinloMag = true;

    let animX: any = null;
    let animY: any = null;

    const onMove = (e: PointerEvent) => {
      const rect = el.getBoundingClientRect();
      const dx = (e.clientX - rect.left - rect.width / 2) * 0.22;
      const dy = (e.clientY - rect.top - rect.height / 2) * 0.28;
      animX?.stop?.();
      animY?.stop?.();
      animX = animate(el, { x: dx }, { duration: 0.45, ease: 'easeOut' });
      animY = animate(el, { y: dy }, { duration: 0.45, ease: 'easeOut' });
    };

    const onLeave = () => {
      animX?.stop?.();
      animY?.stop?.();
      animX = animate(el, { x: 0 }, { duration: 0.45, ease: 'easeOut' });
      animY = animate(el, { y: 0 }, { duration: 0.45, ease: 'easeOut' });
    };

    el.addEventListener('pointermove', onMove);
    el.addEventListener('pointerleave', onLeave);

    cleanups.push(() => {
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerleave', onLeave);
      delete (el as any).__kinloMag;
    });
  });

  return () => cleanups.forEach((c) => c());
}

/**
 * React hook for initializing magnetic buttons and card lift
 */
export function useKinloInteractions(
  containerRef?: React.RefObject<HTMLElement | null>,
  dependencies: unknown[] = []
) {
  useEffect(() => {
    const root = containerRef?.current ?? document;
    const cleanLift = initCardLift(root);
    const cleanMag = initMagneticButtons(root);

    return () => {
      cleanLift();
      cleanMag();
    };
  }, dependencies);
}
