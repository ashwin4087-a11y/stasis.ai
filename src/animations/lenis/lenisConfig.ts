import Lenis from 'lenis';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

gsap.registerPlugin(ScrollTrigger);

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

  const handleScroll = () => {
    ScrollTrigger.update();
  };

  lenis.on('scroll', handleScroll);

  const updateTicker = (time: number) => {
    lenis.raf(time * 1000);
  };

  gsap.ticker.add(updateTicker);
  gsap.ticker.lagSmoothing(0);

  return {
    lenis,
    destroy: () => {
      lenis.off('scroll', handleScroll);
      gsap.ticker.remove(updateTicker);
      lenis.destroy();
    },
  };
}
