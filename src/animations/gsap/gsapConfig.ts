import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { useGSAP } from '@gsap/react';

gsap.registerPlugin(ScrollTrigger, useGSAP);

/**
 * B7 Single Base Curve: cubic-bezier(0.22, 1, 0.36, 1)
 */
export const BASE_EASE_CSS = 'cubic-bezier(0.22, 1, 0.36, 1)';

export { gsap, ScrollTrigger, useGSAP };
