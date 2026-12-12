import Lenis from 'lenis';

export interface LenisController {
  lenis: Lenis;
  destroy: () => void;
}

export function createLenisInstance(): LenisController {
  const lenis = new Lenis({
    duration: 1.05,
    easing: (t: number) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
    smoothWheel: true,
    wheelMultiplier: 0.95,
    touchMultiplier: 1.5,
    prevent: (node: HTMLElement) => {
      return (
        node.hasAttribute('data-lenis-prevent') ||
        Boolean(node.closest('[data-lenis-prevent]'))
      );
    },
  });

  let rafId = 0;
  const raf = (time: number) => {
    lenis.raf(time);
    rafId = window.requestAnimationFrame(raf);
  };
  rafId = window.requestAnimationFrame(raf);

  return {
    lenis,
    destroy: () => {
      window.cancelAnimationFrame(rafId);
      lenis.destroy();
    },
  };
}
