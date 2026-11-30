import React, { useState, useEffect, useRef, useCallback } from 'react';
import { BrandLogo } from '../shared/BrandLogo';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { useMotion } from '../../providers/MotionProvider';
import {
  ArrowRight,
  CheckCircle,
  WarningCircle,
  ShieldWarning,
  FileText,
  Scales,
  CalendarBlank,
  ShieldCheck,
  CaretDown,
  LockKey,
  X,
  FolderOpen,
  GitDiff,
  BookOpenText,
} from '@phosphor-icons/react';

export type WorkspaceSectionId =
  | 'overview'
  | 'documents'
  | 'comparison'
  | 'findings'
  | 'research'
  | 'graph'
  | 'temporal_compliance'
  | 'multilingual_benchmark'
  | 'architecture';

interface EditorialLandingViewProps {
  onEnterWorkspace: (section?: WorkspaceSectionId) => void;
  documentCount: number;
  claimCount: number;
  findingCount: number;
  onReplayIntro?: () => void;
}

const TAGLINE_LINES: string[][] = [
  ['Legal', 'texts', 'change.'],
  ['Their', 'relationships', 'matter.'],
  ['STASIS', 'finds', 'what', "doesn't", 'add', 'up.'],
];

const TOTAL_TAGLINE_WORDS = TAGLINE_LINES.reduce(
  (sum, line) => sum + line.length,
  0
);

const NAV_ITEMS: { id: string; label: string; href: string }[] = [
  { id: 'hero', label: 'Overview', href: '#hero' },
  { id: 'benefits', label: 'Benefits', href: '#benefits' },
  { id: 'how-it-works', label: 'How it works', href: '#how-it-works' },
  { id: 'proof', label: 'Methodology', href: '#proof' },
  { id: 'faq', label: 'FAQ', href: '#faq' },
];

const FAQ_ITEMS: { question: string; answer: string }[] = [
  {
    question: 'What is STASIS.ai?',
    answer:
      'STASIS.ai is a legal intelligence and regulatory reasoning workspace focused on Indian labour and employment law. It ingests statutory instruments, extracts structured legal claims with page level provenance, and compares provisions across time and jurisdiction to surface potential inconsistencies for human review.',
  },
  {
    question: 'How is STASIS different from ordinary legal document search?',
    answer:
      'Keyword and vector search retrieve paragraphs that look similar in wording, but they do not separate a valid statutory amendment from an unauthorized conflict. STASIS extracts structured parameters such as obligations, deadlines, thresholds and exceptions, and evaluates semantic, legal and applicability layers separately.',
  },
  {
    question: 'Which documents can I upload?',
    answer:
      'You can upload Central Acts, Central and State Rules, amendment notifications, commencement notifications, departmental circulars, and scanned regional gazettes such as Tamil and bilingual Hindi or English notifications.',
  },
  {
    question: 'How does STASIS handle amendments and commencement dates?',
    answer:
      'In Indian legislation, the date an amendment is published in the Gazette is often different from the date it comes into force. STASIS records publication dates, commencement notifications and effective date ranges separately so point in time queries reflect the provision actually in force on a chosen date.',
  },
  {
    question: 'How are potential contradictions identified?',
    answer:
      'Each candidate provision pair is evaluated across three distinct layers: first, whether the raw obligations or deadlines conflict semantically; second, whether a legal relationship such as an amendment, exception, supersession or repeal explains the difference; and third, whether both provisions apply to the same entity, jurisdiction and effective period.',
  },
  {
    question: 'What happens when the available evidence is insufficient?',
    answer:
      'When a connecting commencement notification, state rule or statutory cross reference is missing from the uploaded collection, STASIS outputs the verdict Insufficient evidence and abstains from declaring a conflict.',
  },
  {
    question: 'Does STASIS replace legal research or professional legal advice?',
    answer:
      'No. STASIS is an evidence based legal research system that surfaces candidate findings linked to verbatim source passages, sections and page numbers. It does not determine legal validity, certify statutory compliance or replace qualified legal counsel.',
  },
];

export const EditorialLandingView: React.FC<EditorialLandingViewProps> = ({
  onEnterWorkspace,
  onReplayIntro,
}) => {
  const prefersReducedMotion = useReducedMotion();
  const { lenis } = useMotion();
  const [mobileMenuOpen, setMobileMenuOpen] = useState<boolean>(false);
  const [activeNavId, setActiveNavId] = useState<string>('hero');
  const [authModalOpen, setAuthModalOpen] = useState<boolean>(false);
  const [policyModal, setPolicyModal] = useState<
    'privacy' | 'terms' | '404' | null
  >(null);
  const [openFaqIndex, setOpenFaqIndex] = useState<number | null>(0);

  // Desktop nav sliding sand-beige underline measurement refs
  const desktopNavContainerRef = useRef<HTMLDivElement | null>(null);
  const navLinkRefs = useRef<Record<string, HTMLAnchorElement | null>>({});
  const [underlineGeometry, setUnderlineGeometry] = useState<{
    left: number;
    width: number;
    ready: boolean;
  }>({ left: 0, width: 0, ready: false });

  // Programmatic scroll lock to prevent IntersectionObserver and click handler from fighting
  const programmaticTargetRef = useRef<string | null>(null);
  const programmaticTimeoutRef = useRef<number | null>(null);

  // Hero Primary CTA ("Join the research preview") email state
  const [previewEmail, setPreviewEmail] = useState<string>('');
  const [emailStatus, setEmailStatus] = useState<
    'idle' | 'submitting' | 'success' | 'error'
  >('idle');
  const [emailError, setEmailError] = useState<string>('');

  // Final CTA ("Join the research preview") email state
  const [finalEmail, setFinalEmail] = useState<string>('');
  const [finalEmailStatus, setFinalEmailStatus] = useState<
    'idle' | 'submitting' | 'success' | 'error'
  >('idle');
  const [finalEmailError, setFinalEmailError] = useState<string>('');

  // Sign-in modal state
  const [signInEmail, setSignInEmail] = useState<string>('');
  const [signInError, setSignInError] = useState<string>('');
  const [signInSuccess, setSignInSuccess] = useState<boolean>(false);

  // B11 Tagline word-by-word scroll activation state
  const taglineSectionRef = useRef<HTMLElement | null>(null);
  const [activeWordCount, setActiveWordCount] = useState<number>(
    prefersReducedMotion ? TOTAL_TAGLINE_WORDS : 0
  );
  const taglineCompletedRef = useRef<boolean>(false);

  // B7 Section scroll reveal container ref
  const pageContainerRef = useRef<HTMLDivElement | null>(null);

  // Measure and position the sliding sand-beige underline beneath the active desktop navigation item
  const syncUnderlineGeometry = useCallback(() => {
    const containerEl = desktopNavContainerRef.current;
    const activeLinkEl = navLinkRefs.current[activeNavId];
    if (!containerEl || !activeLinkEl) return;

    const containerRect = containerEl.getBoundingClientRect();
    const linkRect = activeLinkEl.getBoundingClientRect();

    setUnderlineGeometry({
      left: linkRect.left - containerRect.left,
      width: linkRect.width,
      ready: linkRect.width > 0,
    });
  }, [activeNavId]);

  useEffect(() => {
    syncUnderlineGeometry();
    window.addEventListener('resize', syncUnderlineGeometry);
    return () => window.removeEventListener('resize', syncUnderlineGeometry);
  }, [syncUnderlineGeometry]);

  // Smooth scroll to section by ID, respecting sticky navigation offset (88px) and reduced motion
  const scrollToSectionId = useCallback(
    (sectionId: string, pushHistoryHash = true) => {
      const targetEl = document.getElementById(sectionId);
      if (!targetEl) return;

      const navOffset = 84;
      setActiveNavId(sectionId);
      programmaticTargetRef.current = sectionId;

      if (programmaticTimeoutRef.current !== null) {
        window.clearTimeout(programmaticTimeoutRef.current);
      }
      programmaticTimeoutRef.current = window.setTimeout(() => {
        programmaticTargetRef.current = null;
        programmaticTimeoutRef.current = null;
      }, 850);

      if (pushHistoryHash && typeof window !== 'undefined') {
        const nextHash = `#${sectionId}`;
        if (window.location.hash !== nextHash) {
          window.history.pushState(null, '', nextHash);
        }
      }

      const targetTop = Math.max(
        0,
        targetEl.getBoundingClientRect().top + window.scrollY - navOffset
      );

      if (lenis && !prefersReducedMotion) {
        lenis.scrollTo(targetTop, { duration: 0.72 });
      } else {
        window.scrollTo({
          top: targetTop,
          behavior: prefersReducedMotion ? 'auto' : 'smooth',
        });
      }
    },
    [lenis, prefersReducedMotion]
  );

  // Scroll-Spy Navigation with IntersectionObserver + top/bottom boundary detection + popstate support
  useEffect(() => {
    const sectionIds = NAV_ITEMS.map((item) => item.id);
    const ratios = new Map<string, number>();
    sectionIds.forEach((id) => ratios.set(id, 0));

    const evaluateActiveSection = () => {
      // If user just clicked a nav item, do not fight the smooth scroll transition
      if (programmaticTargetRef.current) {
        const targetEl = document.getElementById(programmaticTargetRef.current);
        if (targetEl) {
          const rect = targetEl.getBoundingClientRect();
          if (Math.abs(rect.top - 84) < 28) {
            programmaticTargetRef.current = null;
          }
        }
        if (programmaticTargetRef.current) return;
      }

      const scrollY = window.scrollY;
      const viewportHeight = window.innerHeight || 800;
      const docHeight = document.documentElement.scrollHeight;

      // Top of page boundary -> always Overview ('hero')
      if (scrollY < 100) {
        setActiveNavId((prev) => (prev === 'hero' ? prev : 'hero'));
        return;
      }

      // Bottom of page boundary -> ensure final observed section ('faq') becomes active
      if (scrollY + viewportHeight >= docHeight - 64) {
        setActiveNavId((prev) => (prev === 'faq' ? prev : 'faq'));
        return;
      }

      // Deliberate viewport activation line (30% from top of viewport, accounting for sticky nav)
      const activationLineY = Math.max(112, viewportHeight * 0.3);
      let candidateByLine: string | null = null;

      for (const id of sectionIds) {
        const el = document.getElementById(id);
        if (!el) continue;
        const rect = el.getBoundingClientRect();
        if (rect.top <= activationLineY && rect.bottom >= activationLineY) {
          candidateByLine = id;
        }
      }

      if (candidateByLine) {
        setActiveNavId((prev) =>
          prev === candidateByLine ? prev : candidateByLine
        );
        return;
      }

      // Fallback: pick section with highest intersection ratio or closest to activation line
      let bestId = sectionIds[0];
      let bestScore = -Infinity;

      for (const id of sectionIds) {
        const el = document.getElementById(id);
        if (!el) continue;
        const rect = el.getBoundingClientRect();
        const ratio = ratios.get(id) ?? 0;
        const distancePenalty = Math.abs(rect.top - activationLineY) * 0.0005;
        const score = ratio - distancePenalty;
        if (score > bestScore) {
          bestScore = score;
          bestId = id;
        }
      }

      setActiveNavId((prev) => (prev === bestId ? prev : bestId));
    };

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          const id = entry.target.id;
          if (id) {
            ratios.set(id, entry.isIntersecting ? entry.intersectionRatio : 0);
          }
        });
        evaluateActiveSection();
      },
      {
        root: null,
        // Account for fixed navigation height at the top and focus on the active reading band
        rootMargin: '-88px 0px -38% 0px',
        threshold: [0, 0.1, 0.25, 0.4, 0.6, 0.8, 1],
      }
    );

    sectionIds.forEach((id) => {
      const el = document.getElementById(id);
      if (el) observer.observe(el);
    });

    let rafId: number | null = null;
    const handleScroll = () => {
      if (rafId !== null) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = null;
        evaluateActiveSection();
      });
    };

    window.addEventListener('scroll', handleScroll, { passive: true });

    // Initial hash navigation & browser back/forward support
    const handleHashNavigation = () => {
      const rawHash = window.location.hash.replace(/^#/, '');
      if (rawHash && sectionIds.includes(rawHash)) {
        scrollToSectionId(rawHash, false);
      } else {
        evaluateActiveSection();
      }
    };

    if (window.location.hash) {
      handleHashNavigation();
    } else {
      evaluateActiveSection();
    }

    window.addEventListener('popstate', handleHashNavigation);
    window.addEventListener('hashchange', handleHashNavigation);

    return () => {
      observer.disconnect();
      window.removeEventListener('scroll', handleScroll);
      window.removeEventListener('popstate', handleHashNavigation);
      window.removeEventListener('hashchange', handleHashNavigation);
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
      if (programmaticTimeoutRef.current !== null) {
        window.clearTimeout(programmaticTimeoutRef.current);
      }
    };
  }, [scrollToSectionId]);

  // B11 Tagline word-by-word scroll activation
  useEffect(() => {
    if (prefersReducedMotion) {
      setActiveWordCount(TOTAL_TAGLINE_WORDS);
      taglineCompletedRef.current = true;
      return;
    }

    const sectionEl = taglineSectionRef.current;
    if (!sectionEl) return;

    let rafId: number | null = null;
    let isIntersecting = false;

    const updateWordsOnScroll = () => {
      rafId = null;
      if (!sectionEl || taglineCompletedRef.current) return;
      const rect = sectionEl.getBoundingClientRect();
      const viewportHeight = window.innerHeight || 800;

      const startY = viewportHeight * 0.82;
      const endY = viewportHeight * 0.28;
      const rawProgress = (startY - rect.top) / (startY - endY);
      const clamped = Math.max(0, Math.min(1, rawProgress));
      const nextCount = Math.round(clamped * TOTAL_TAGLINE_WORDS);

      setActiveWordCount((prev) => {
        const updated = Math.max(prev, nextCount);
        if (updated >= TOTAL_TAGLINE_WORDS) {
          taglineCompletedRef.current = true;
        }
        return updated;
      });
    };

    const handleScroll = () => {
      if (!isIntersecting || taglineCompletedRef.current || rafId !== null)
        return;
      rafId = window.requestAnimationFrame(updateWordsOnScroll);
    };

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          isIntersecting = entry.isIntersecting;
          if (entry.isIntersecting) {
            updateWordsOnScroll();
          }
        });
      },
      { threshold: [0, 0.15, 0.3, 0.5, 0.75, 1] }
    );

    observer.observe(sectionEl);
    window.addEventListener('scroll', handleScroll, { passive: true });

    return () => {
      observer.disconnect();
      window.removeEventListener('scroll', handleScroll);
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
    };
  }, [prefersReducedMotion]);

  // B7 Section scroll reveal observer
  useEffect(() => {
    const root = pageContainerRef.current;
    if (!root) return;
    const revealTargets = root.querySelectorAll('.b7-scroll-reveal');

    if (prefersReducedMotion) {
      revealTargets.forEach((el) => {
        el.classList.remove('opacity-0', 'translate-y-8');
        el.classList.add('opacity-100', 'translate-y-0');
      });
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.remove('opacity-0', 'translate-y-8');
            entry.target.classList.add('opacity-100', 'translate-y-0');
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.12, rootMargin: '0px 0px -40px 0px' }
    );

    revealTargets.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [prefersReducedMotion]);

  const validateEmail = (value: string): string | null => {
    const trimmed = value.trim();
    if (!trimmed) {
      return 'Enter your email address to join the research preview.';
    }
    const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailPattern.test(trimmed)) {
      return 'Enter a valid email address such as name@institution.edu.';
    }
    return null;
  };

  const handleJoinPreviewSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const errorMsg = validateEmail(previewEmail);
    if (errorMsg) {
      setEmailStatus('error');
      setEmailError(errorMsg);
      return;
    }

    setEmailError('');
    setEmailStatus('submitting');
    window.setTimeout(() => {
      setEmailStatus('success');
    }, 350);
  };

  const handleFinalPreviewSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const errorMsg = validateEmail(finalEmail);
    if (errorMsg) {
      setFinalEmailStatus('error');
      setFinalEmailError(errorMsg);
      return;
    }

    setFinalEmailError('');
    setFinalEmailStatus('submitting');
    window.setTimeout(() => {
      setFinalEmailStatus('success');
    }, 350);
  };

  const handleSignInSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = signInEmail.trim();
    const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!trimmed || !emailPattern.test(trimmed)) {
      setSignInError('Enter a valid institutional or work email address.');
      return;
    }
    setSignInError('');
    setSignInSuccess(true);
  };

  const faqJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: FAQ_ITEMS.map((item) => ({
      '@type': 'Question',
      name: item.question,
      acceptedAnswer: {
        '@type': 'Answer',
        text: item.answer,
      },
    })),
  };

  let runningWordIndex = 0;

  return (
    <div
      ref={pageContainerRef}
      className="min-h-screen bg-[var(--surface-page)] text-[var(--text-primary)] selection:bg-[var(--stasis-forest)] selection:text-[var(--text-primary)] overflow-x-hidden"
    >
      {/* FAQ Structured Data (JSON-LD matching visible FAQ verbatim) */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(faqJsonLd) }}
      />

      {/* Skip to content link (B10 requirement) */}
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-50 focus:bg-[var(--stasis-forest)] focus:text-[var(--text-primary)] focus:py-2 focus:px-3 focus:rounded-lg focus:border focus:border-[var(--action-primary)] button-sm"
      >
        Skip to main content
      </a>

      {/* Stable Floating Navigation Bar: Deep Forest Green (--surface-nav) with subtle --border-forest borders.
          Notice: The navigation bar itself never animates on scroll; only the active text state and sliding sand-beige underline transition. */}
      <header className="fixed top-4 inset-x-0 z-40 flex justify-center px-4 pointer-events-none">
        <nav
          aria-label="Primary navigation"
          className="pointer-events-auto flex items-center justify-between gap-6 py-2.5 px-4 bg-[var(--surface-nav)]/95 backdrop-blur-md border border-[var(--border-forest)] rounded-xl max-w-[1080px] w-full"
        >
          {/* Official STASIS.ai Logo */}
          <BrandLogo
            size="md"
            onClick={() => {
              scrollToSectionId('hero');
            }}
            ariaLabel="STASIS.ai home"
          />

          {/* Desktop Navigation Links with Animated Sliding Sand-Beige Underline */}
          <div
            ref={desktopNavContainerRef}
            className="hidden md:flex items-center gap-7 relative py-1"
          >
            {NAV_ITEMS.map((link) => {
              const isCurrent = activeNavId === link.id;
              return (
                <a
                  key={link.id}
                  href={link.href}
                  ref={(el) => {
                    navLinkRefs.current[link.id] = el;
                  }}
                  aria-current={isCurrent ? 'page' : undefined}
                  onClick={(e) => {
                    e.preventDefault();
                    scrollToSectionId(link.id);
                  }}
                  className={`caption-1 pb-1 transition-colors duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--action-primary)] rounded-sm whitespace-nowrap ${
                    isCurrent
                      ? 'text-[var(--text-primary)] font-semibold'
                      : 'text-[var(--text-secondary)]/80 hover:text-[var(--text-primary)]'
                  }`}
                >
                  {link.label}
                </a>
              );
            })}
            <button
              type="button"
              onClick={() => onEnterWorkspace('overview')}
              className="caption-1 pb-1 text-[var(--text-secondary)]/80 hover:text-[var(--text-primary)] transition-colors duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--action-primary)] rounded-sm whitespace-nowrap"
            >
              Workspace
            </button>

            {/* Restrained Sand-Beige Sliding Active Underline */}
            <span
              aria-hidden="true"
              style={{
                transform: `translate3d(${underlineGeometry.left}px, 0, 0)`,
                width: `${underlineGeometry.width}px`,
                opacity: underlineGeometry.ready ? 1 : 0,
              }}
              className="pointer-events-none absolute bottom-0 left-0 h-[2px] bg-[var(--highlight-active)] rounded-full transition-[transform,width,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
            />
          </div>

          {/* Desktop Right Actions */}
          <div className="hidden md:flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => {
                setSignInSuccess(false);
                setSignInError('');
                setAuthModalOpen(true);
              }}
              className="button-xsm py-2 px-3 text-[var(--text-secondary)] hover:text-[var(--text-primary)] bg-[var(--stasis-forest)] hover:bg-[var(--stasis-forest-surface)] border border-[var(--border-forest)] rounded-lg active:scale-[0.98] transition-[transform,opacity,background-color] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--action-primary)]"
            >
              Sign in
            </button>
            <a
              href="#hero-preview-form"
              onClick={(e) => {
                e.preventDefault();
                scrollToSectionId('hero');
                const inputEl = document.getElementById('hero-preview-email');
                inputEl?.focus();
              }}
              className="button-xsm py-2 px-3 text-[var(--text-primary)] bg-[var(--action-primary)] hover:opacity-90 rounded-lg active:scale-[0.98] transition-[transform,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--text-primary)]"
            >
              Join the research preview
            </a>
          </div>

          {/* Mobile Hamburger / Close Menu Toggle */}
          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            aria-expanded={mobileMenuOpen}
            aria-controls="mobile-navigation-panel"
            aria-label={
              mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'
            }
            className="md:hidden relative w-10 h-10 flex items-center justify-center rounded-lg bg-[var(--stasis-forest)] border border-[var(--border-forest)] text-[var(--text-primary)] active:scale-[0.98] transition-[transform,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--action-primary)]"
          >
            <span className="sr-only">Toggle navigation</span>
            <div className="w-5 h-4 relative flex flex-col justify-between">
              <span
                className={`block h-0.5 w-5 bg-[var(--text-primary)] transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                  mobileMenuOpen ? 'translate-y-[7px] rotate-45' : ''
                }`}
              />
              <span
                className={`block h-0.5 w-5 bg-[var(--text-primary)] transition-opacity duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                  mobileMenuOpen ? 'opacity-0' : 'opacity-100'
                }`}
              />
              <span
                className={`block h-0.5 w-5 bg-[var(--text-primary)] transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                  mobileMenuOpen ? '-translate-y-[7px] -rotate-45' : ''
                }`}
              />
            </div>
          </button>
        </nav>
      </header>

      {/* Full-Height Mobile Navigation Panel with Active Sand-Beige Underline Tracking */}
      <div
        id="mobile-navigation-panel"
        aria-hidden={!mobileMenuOpen}
        className={`fixed inset-0 z-30 bg-[var(--surface-nav)]/95 backdrop-blur-xl md:hidden flex flex-col justify-between pt-24 pb-8 px-6 transition-opacity duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          mobileMenuOpen
            ? 'opacity-100 pointer-events-auto'
            : 'opacity-0 pointer-events-none'
        }`}
      >
        <div className="space-y-6">
          <BrandLogo
            size="lg"
            onClick={() => {
              setMobileMenuOpen(false);
              scrollToSectionId('hero');
            }}
          />
          <div className="flex flex-col gap-4 pt-4 border-t border-[var(--border-forest)]">
            {[
              ...NAV_ITEMS,
              {
                id: 'workspace',
                label: 'Open interactive workspace',
                href: '#workspace',
              },
            ].map((item, index) => {
              const delayMs = Math.min(index * 60, 300);
              const isCurrent = activeNavId === item.id;
              return (
                <a
                  key={item.id}
                  href={item.href}
                  aria-current={isCurrent ? 'page' : undefined}
                  style={{
                    transitionDelay: mobileMenuOpen ? `${delayMs}ms` : '0ms',
                  }}
                  onClick={(e) => {
                    e.preventDefault();
                    setMobileMenuOpen(false);
                    if (item.id === 'workspace') {
                      onEnterWorkspace('overview');
                    } else {
                      scrollToSectionId(item.id);
                    }
                  }}
                  className={`heading-5 inline-flex items-center gap-3 w-fit pb-1 border-b-2 transition-[transform,opacity,border-color,color] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                    mobileMenuOpen
                      ? 'opacity-100 translate-y-0'
                      : 'opacity-0 translate-y-6'
                  } ${
                    isCurrent
                      ? 'text-[var(--text-primary)] border-[var(--highlight-active)]'
                      : 'text-[var(--text-secondary)]/85 border-transparent hover:text-[var(--text-primary)]'
                  }`}
                >
                  <span>{item.label}</span>
                </a>
              );
            })}
          </div>
        </div>

        <div className="space-y-3">
          <button
            type="button"
            onClick={() => {
              setMobileMenuOpen(false);
              setAuthModalOpen(true);
            }}
            className="button-md py-2 px-3 w-full text-[var(--text-primary)] bg-[var(--stasis-forest)] border border-[var(--border-forest)] rounded-lg active:scale-[0.98] transition-[transform,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer"
          >
            Sign in to research preview
          </button>
          <a
            href="#hero-preview-form"
            onClick={(e) => {
              e.preventDefault();
              setMobileMenuOpen(false);
              scrollToSectionId('hero');
            }}
            className="button-md py-2 px-3 w-full text-[var(--text-primary)] bg-[var(--action-primary)] rounded-lg flex items-center justify-center gap-2 active:scale-[0.98] transition-[transform,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer"
          >
            <span>Join the research preview</span>
            <ArrowRight size={18} weight="bold" />
          </a>
        </div>
      </div>

      <main id="main-content">
        {/* =====================================================================
            SECTION 1: APPROVED HERO (Preserved verbatim with scroll-mt-24)
           ===================================================================== */}
        <section
          id="hero"
          className="scroll-mt-24 bg-[var(--stasis-dark-forest)] text-[var(--text-primary)] pt-28 pb-20 sm:pt-36 sm:pb-24 px-4 sm:px-6 border-b border-[var(--border-forest)]"
        >
          <div className="max-w-[1120px] mx-auto space-y-12">
            {/* Hero Copy Block (680px max width on heading and subheading) */}
            <div className="space-y-6 max-w-[680px]">
              <div className="caption-3 font-mono text-[var(--text-secondary)]">
                STASIS.AI · LEGAL INTELLIGENCE FOR INDIAN LABOUR LAW
              </div>

              {/* Heading 1 with left-to-right gradient text, max-w-[680px], meaningful line breaks */}
              <h1 className="heading-1 hero-heading-gradient-dark max-w-[680px]">
                Find what doesn&apos;t
                <br />
                add up in the law.
              </h1>

              {/* Subheadline (680px max): uploading an Act, its Rules and a notification, and getting cited findings */}
              <p className="body-2 text-[var(--text-secondary)] max-w-[680px]">
                Upload an Act, its Rules and a subsequent notification in one
                workspace. Receive structured inconsistency findings cited to
                the exact document, version, section and page.
              </p>

              {/* One Primary CTA: "Join the research preview" (--action-primary) with an email field */}
              <form
                id="hero-preview-form"
                onSubmit={handleJoinPreviewSubmit}
                noValidate
                className="space-y-3 pt-2 max-w-[520px]"
              >
                <label htmlFor="hero-preview-email" className="sr-only">
                  Email address for the research preview
                </label>
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                  <input
                    id="hero-preview-email"
                    type="email"
                    value={previewEmail}
                    onChange={(e) => {
                      setPreviewEmail(e.target.value);
                      if (emailStatus === 'error') {
                        setEmailStatus('idle');
                        setEmailError('');
                      }
                    }}
                    placeholder="researcher@institution.edu"
                    aria-invalid={emailStatus === 'error'}
                    aria-describedby={
                      emailStatus === 'error' ? 'hero-email-error' : undefined
                    }
                    className="flex-1 py-2 px-3 body-6 bg-[var(--stasis-forest)] border border-[var(--border-forest)] rounded-lg text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--action-primary)]"
                  />
                  <button
                    type="submit"
                    disabled={emailStatus === 'submitting'}
                    className="button-sm py-2 px-3 text-[var(--text-primary)] bg-[var(--action-primary)] hover:opacity-90 disabled:opacity-50 rounded-lg inline-flex items-center justify-center gap-2 shrink-0 active:scale-[0.98] transition-[transform,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--text-primary)]"
                  >
                    <span>
                      {emailStatus === 'submitting'
                        ? 'Joining preview...'
                        : 'Join the research preview'}
                    </span>
                    <ArrowRight size={16} weight="bold" />
                  </button>
                </div>

                {/* Inline Specific Error State (B9) */}
                {emailStatus === 'error' && (
                  <div
                    id="hero-email-error"
                    role="alert"
                    className="flex items-center gap-2 caption-2 text-[var(--action-primary)]"
                  >
                    <WarningCircle size={16} className="shrink-0" />
                    <span>{emailError}</span>
                  </div>
                )}

                {/* Calm Confirmation State (B8) */}
                {emailStatus === 'success' && (
                  <div
                    role="status"
                    className="p-3 bg-[var(--stasis-forest)] border border-[var(--border-forest)] rounded-lg flex items-center justify-between gap-3 caption-2 text-[var(--text-secondary)]"
                  >
                    <div className="flex items-center gap-2">
                      <CheckCircle
                        size={16}
                        className="text-[var(--text-metadata)] shrink-0"
                      />
                      <span>
                        Preview request recorded for{' '}
                        <strong className="font-mono text-[var(--text-primary)]">
                          {previewEmail}
                        </strong>
                        .
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => onEnterWorkspace('comparison')}
                      className="button-xsm py-2 px-3 text-[var(--text-primary)] bg-[var(--stasis-forest-surface)] border border-[var(--text-metadata)]/40 rounded-md active:scale-[0.98] transition-[transform,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer shrink-0"
                    >
                      Open workspace
                    </button>
                  </div>
                )}

                {/* One proof line stating only what is true */}
                <p className="caption-2 text-[var(--text-secondary)]">
                  Designed to be measured against two baselines on a frozen
                  benchmark
                </p>
              </form>
            </div>

            {/* Hero Visual: Finding Card (--stasis-forest with --stasis-forest-surface surfaces and subtle forest/sand borders) */}
            {/* Nested Radius Math (B3): Outer card rounded-3xl (24px) with p-4 (16px) -> Inner cards rounded-lg (8px) because 24 - 16 = 8 */}
            <div
              aria-label="Illustrative finding card preview"
              className="p-4 bg-[var(--stasis-forest)] border border-[var(--border-forest)] rounded-3xl space-y-4"
            >
              {/* Card Header with Fictional Label, Effective Date, and Blueprint Verdict Chip */}
              <div className="flex flex-wrap items-center justify-between gap-3 px-2 pt-1">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="caption-3 font-mono text-[var(--text-secondary)]">
                    Illustrative example, fictional
                  </span>
                  <span className="caption-4 font-mono text-[var(--text-metadata)]">
                    ·
                  </span>
                  <span className="caption-3 font-mono text-[var(--text-secondary)]">
                    Effective date: 2025 09 05
                  </span>
                </div>

                {/* Verdict Chip using one of the four blueprint labels */}
                <div className="inline-flex items-center gap-2 py-1 px-3 bg-[var(--stasis-forest-surface)] border border-[var(--action-primary)] rounded-lg">
                  <ShieldWarning
                    size={16}
                    className="text-[var(--action-primary)] shrink-0"
                  />
                  <span className="caption-3 font-mono text-[var(--text-primary)]">
                    Potential contradiction detected
                  </span>
                </div>
              </div>

              {/* Two Source Passages with Complete Provenance (source text, document, version, section and page) */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {/* Source Passage A */}
                <div className="p-4 bg-[var(--stasis-forest-surface)] border border-[var(--text-secondary)]/20 rounded-lg space-y-3 flex flex-col justify-between">
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2 caption-4 font-mono text-[var(--text-secondary)]">
                      <span className="inline-flex items-center gap-1.5">
                        <FileText
                          size={14}
                          className="text-[var(--text-secondary)]"
                        />
                        <span>DOC 003 · Version v2.0 (Amended Rule)</span>
                      </span>
                      <span>Clause 2 amending Rule 51(1) · Page 2</span>
                    </div>
                    <div className="title-4 text-[var(--text-primary)]">
                      Code on Wages (Central) Amendment Rules, 2025 (G.S.R.
                      412(E))
                    </div>
                    <p className="caption-2 font-mono text-[var(--text-secondary)]">
                      &ldquo;In Rule 51, in sub rule (1), for the words within
                      30 days of the end of the financial year, the words within
                      45 days of the end of the financial year, on or before the
                      15th day of May shall be substituted.&rdquo;
                    </p>
                  </div>
                  <div className="pt-2 border-t border-[var(--text-secondary)]/20 flex flex-wrap items-center justify-between gap-2 caption-4 font-mono text-[var(--text-secondary)]">
                    <span>
                      Commenced: 2025 08 01 via Notification S.O. 2891(E)
                    </span>
                    <span className="text-[var(--text-primary)]">
                      In force on 2025 09 05
                    </span>
                  </div>
                </div>

                {/* Source Passage B */}
                <div className="p-4 bg-[var(--stasis-forest-surface)] border border-[var(--action-primary)] rounded-lg space-y-3 flex flex-col justify-between">
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2 caption-4 font-mono text-[var(--text-secondary)]">
                      <span className="inline-flex items-center gap-1.5">
                        <Scales
                          size={14}
                          className="text-[var(--action-primary)]"
                        />
                        <span>DOC 005 · Version v1.0 (Executive Circular)</span>
                      </span>
                      <span>Paragraph 3(b) · Page 2</span>
                    </div>
                    <div className="title-4 text-[var(--text-primary)]">
                      Departmental Enforcement Circular No. CLC/2025/Ret 09
                    </div>
                    <p className="caption-2 font-mono text-[var(--text-secondary)]">
                      &ldquo;All Regional Labour Commissioners are hereby
                      directed to initiate automated show cause notices against
                      any registered establishment that fails to upload the Form
                      IV annual return within 15 days of the end of the
                      financial year.&rdquo;
                    </p>
                  </div>
                  <div className="pt-2 border-t border-[var(--text-secondary)]/20 flex flex-wrap items-center justify-between gap-2 caption-4 font-mono text-[var(--text-secondary)]">
                    <span>Effective: 2025 09 05 · Central jurisdiction</span>
                    <span className="text-[var(--action-primary)]">
                      15 day vs 45 day return window
                    </span>
                  </div>
                </div>
              </div>

              {/* Finding Summary Footer Bar inside the Hero Card */}
              <div className="p-3 bg-[var(--stasis-forest-surface)] border border-[var(--text-secondary)]/20 rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="caption-2 text-[var(--text-secondary)]">
                  <strong className="text-[var(--text-primary)] font-medium">
                    Three layer reasoning check:
                  </strong>{' '}
                  Incompatible filing deadlines on the same statutory
                  obligation, no superseding authority in an executive circular,
                  and overlapping effective periods after 1 August 2025.
                </div>
                <button
                  type="button"
                  onClick={() => onEnterWorkspace('comparison')}
                  className="button-xsm py-2 px-3 text-[var(--text-primary)] bg-[var(--stasis-forest)] hover:bg-[var(--stasis-dark-forest)] border border-[var(--text-secondary)]/25 rounded-md shrink-0 active:scale-[0.98] transition-[transform,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--action-primary)]"
                >
                  Inspect finding in workspace
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* =====================================================================
            SECTION 2: BENEFITS (Four Visually Balanced Benefit Cards)
           ===================================================================== */}
        <section
          id="benefits"
          className="scroll-mt-24 b7-scroll-reveal opacity-0 translate-y-8 transition-[transform,opacity] duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] bg-[var(--surface-page)] text-[var(--text-primary)] py-20 sm:py-24 px-4 sm:px-6 border-b border-[var(--border-subtle)]"
        >
          <div className="max-w-[1120px] mx-auto space-y-12">
            <div className="max-w-[680px] space-y-3">
              <div className="caption-3 font-mono text-[var(--text-metadata)]">
                EVIDENCE FIRST LEGAL REASONING
              </div>
              <h2 className="heading-3 text-[var(--text-primary)]">
                Built for statutory precision rather than generic text
                summarization.
              </h2>
              <p className="body-6 text-[var(--text-secondary)]">
                Every design choice in STASIS addresses a specific failure mode
                of standard language models on Indian statutory instruments.
              </p>
            </div>

            {/* 4 Benefit Cards (Consistent --surface-card #203D32, --border-card #304D40, inner icon badge --surface-card-elevated #304D40, rounded-2xl, p-6) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
              {/* Card 1: Cited to the page */}
              <article className="p-6 bg-[var(--surface-card)] border border-[var(--border-card)] hover:border-[var(--border-sand)]/40 transition-colors duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] rounded-2xl flex flex-col justify-between space-y-6">
                <div className="space-y-4">
                  <div className="w-10 h-10 rounded-lg bg-[var(--surface-card-elevated)] border border-[var(--border-sand)]/20 flex items-center justify-center text-[var(--text-secondary)]">
                    <FileText size={20} />
                  </div>
                  <h3 className="title-2 text-[var(--text-primary)]">
                    Cited to the page
                  </h3>
                  <p className="body-6 text-[var(--text-secondary)]">
                    Every finding links to its original source passage,
                    document, version, provision or section, and page number.
                  </p>
                </div>
                <div className="pt-4 border-t border-[var(--border-subtle)] caption-4 font-mono text-[var(--text-metadata)]">
                  Provenance gate: verbatim substring verified
                </div>
              </article>

              {/* Card 2: Dates kept apart */}
              <article className="p-6 bg-[var(--surface-card)] border border-[var(--border-card)] hover:border-[var(--border-sand)]/40 transition-colors duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] rounded-2xl flex flex-col justify-between space-y-6">
                <div className="space-y-4">
                  <div className="w-10 h-10 rounded-lg bg-[var(--surface-card-elevated)] border border-[var(--border-sand)]/20 flex items-center justify-center text-[var(--text-secondary)]">
                    <CalendarBlank size={20} />
                  </div>
                  <h3 className="title-2 text-[var(--text-primary)]">
                    Dates kept apart
                  </h3>
                  <p className="body-6 text-[var(--text-secondary)]">
                    Distinguish publication, commencement and effective dates.
                    Account for staggered commencement and temporal
                    applicability.
                  </p>
                </div>
                <div className="pt-4 border-t border-[var(--border-subtle)] caption-4 font-mono text-[var(--text-metadata)]">
                  Temporal model: publication vs commencement
                </div>
              </article>

              {/* Card 3: Context before conflict */}
              <article className="p-6 bg-[var(--surface-card)] border border-[var(--border-card)] hover:border-[var(--border-sand)]/40 transition-colors duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] rounded-2xl flex flex-col justify-between space-y-6">
                <div className="space-y-4">
                  <div className="w-10 h-10 rounded-lg bg-[var(--surface-card-elevated)] border border-[var(--border-sand)]/20 flex items-center justify-center text-[var(--text-secondary)]">
                    <Scales size={20} />
                  </div>
                  <h3 className="title-2 text-[var(--text-primary)]">
                    Context before conflict
                  </h3>
                  <p className="body-6 text-[var(--text-secondary)]">
                    Consider jurisdiction, legal authority, applicable entities,
                    exceptions and conditions before identifying potential
                    contradictions.
                  </p>
                </div>
                <div className="pt-4 border-t border-[var(--border-subtle)] caption-4 font-mono text-[var(--text-metadata)]">
                  Three layer matrix: semantic, legal, applicability
                </div>
              </article>

              {/* Card 4: Abstains when unsure */}
              <article className="p-6 bg-[var(--surface-card)] border border-[var(--border-card)] hover:border-[var(--border-sand)]/40 transition-colors duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] rounded-2xl flex flex-col justify-between space-y-6">
                <div className="space-y-4">
                  <div className="w-10 h-10 rounded-lg bg-[var(--surface-card-elevated)] border border-[var(--border-sand)]/20 flex items-center justify-center text-[var(--action-primary)]">
                    <ShieldCheck size={20} />
                  </div>
                  <h3 className="title-2 text-[var(--text-primary)]">
                    Abstains when unsure
                  </h3>
                  <p className="body-6 text-[var(--text-secondary)]">
                    Distinguish established findings from possible
                    contradictions and insufficient evidence. Never manufacture
                    certainty when the available documents do not support a
                    conclusion.
                  </p>
                </div>
                <div className="pt-4 border-t border-[var(--border-subtle)] caption-4 font-mono text-[var(--action-primary)]">
                  Explicit verdict: Insufficient evidence
                </div>
              </article>
            </div>
          </div>
        </section>

        {/* =====================================================================
            SECTION 3: MANDATORY B11 TAGLINE REVEAL
           ===================================================================== */}
        <section
          ref={taglineSectionRef}
          aria-label="Central brand thesis"
          className="bg-[var(--surface-elevated)] text-[var(--text-primary)] py-24 sm:py-32 px-4 sm:px-6 border-b border-[var(--border-subtle)]"
        >
          <div className="max-w-[1120px] mx-auto space-y-6">
            <div className="caption-3 font-mono text-[var(--text-metadata)]">
              STATUTORY COHERENCE THESIS
            </div>

            <div className="max-w-[680px] space-y-2">
              {TAGLINE_LINES.map((lineWords, lineIdx) => (
                <p
                  key={lineIdx}
                  className="heading-3 sm:heading-2 text-[var(--text-primary)]"
                >
                  {lineWords.map((word) => {
                    const wordOrder = runningWordIndex;
                    runningWordIndex += 1;
                    const isActivated = wordOrder < activeWordCount;
                    return (
                      <span
                        key={`${lineIdx}-${wordOrder}-${word}`}
                        className={`inline-block mr-[0.26em] last:mr-0 transition-opacity duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                          isActivated ? 'opacity-100' : 'opacity-30'
                        }`}
                      >
                        {word}
                      </span>
                    );
                  })}
                </p>
              ))}
            </div>
          </div>
        </section>

        {/* =====================================================================
            SECTION 4: HOW IT WORKS (Three Clear Steps)
           ===================================================================== */}
        <section
          id="how-it-works"
          className="scroll-mt-24 b7-scroll-reveal opacity-0 translate-y-8 transition-[transform,opacity] duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] bg-[var(--surface-page)] text-[var(--text-primary)] py-20 sm:py-24 px-4 sm:px-6 border-b border-[var(--border-subtle)]"
        >
          <div className="max-w-[1120px] mx-auto space-y-12">
            <div className="max-w-[680px] space-y-3">
              <div className="caption-3 font-mono text-[var(--text-metadata)]">
                HOW IT WORKS · THREE STEP WORKFLOW
              </div>
              <h2 className="heading-3 text-[var(--text-primary)]">
                From raw statutory instruments to cited relationship findings.
              </h2>
              <p className="body-6 text-[var(--text-secondary)]">
                STASIS organizes multi document legal analysis into a
                transparent, auditable workflow while keeping human legal
                judgment in control of final interpretation.
              </p>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              {/* Step 01 */}
              <article className="p-6 bg-[var(--surface-card)] border border-[var(--border-card)] hover:border-[var(--border-sand)]/40 transition-colors duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] rounded-2xl flex flex-col justify-between space-y-6">
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <span className="caption-3 font-mono text-[var(--text-metadata)]">
                      STEP 01
                    </span>
                    <div className="w-10 h-10 rounded-lg bg-[var(--surface-card-elevated)] border border-[var(--border-sand)]/20 flex items-center justify-center text-[var(--text-secondary)]">
                      <FolderOpen size={20} />
                    </div>
                  </div>
                  <h3 className="title-1 text-[var(--text-primary)]">
                    01 · Assemble the legal record
                  </h3>
                  <p className="body-6 text-[var(--text-secondary)]">
                    Upload an Act, its Rules, amendments, commencement
                    notifications, State notifications and relevant circulars.
                  </p>
                </div>
                <div className="p-3 bg-[var(--surface-card-inner)] border border-[var(--border-subtle)] rounded-lg caption-4 font-mono text-[var(--text-metadata)]">
                  Preserves SHA 256 checksums, section boundaries, provisos and
                  page anchors
                </div>
              </article>

              {/* Step 02 */}
              <article className="p-6 bg-[var(--surface-card)] border border-[var(--border-card)] hover:border-[var(--border-sand)]/40 transition-colors duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] rounded-2xl flex flex-col justify-between space-y-6">
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <span className="caption-3 font-mono text-[var(--text-metadata)]">
                      STEP 02
                    </span>
                    <div className="w-10 h-10 rounded-lg bg-[var(--surface-card-elevated)] border border-[var(--border-sand)]/20 flex items-center justify-center text-[var(--text-secondary)]">
                      <GitDiff size={20} />
                    </div>
                  </div>
                  <h3 className="title-1 text-[var(--text-primary)]">
                    02 · Examine provisions in context
                  </h3>
                  <p className="body-6 text-[var(--text-secondary)]">
                    Extract structured legal claims, retrieve relevant passages
                    and examine relationships with temporal and jurisdictional
                    context.
                  </p>
                </div>
                <div className="p-3 bg-[var(--surface-card-inner)] border border-[var(--border-subtle)] rounded-lg caption-4 font-mono text-[var(--text-metadata)]">
                  Separates semantic divergence from amendments, exceptions and
                  effective windows
                </div>
              </article>

              {/* Step 03 */}
              <article className="p-6 bg-[var(--surface-card)] border border-[var(--border-card)] hover:border-[var(--border-sand)]/40 transition-colors duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] rounded-2xl flex flex-col justify-between space-y-6">
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <span className="caption-3 font-mono text-[var(--text-metadata)]">
                      STEP 03
                    </span>
                    <div className="w-10 h-10 rounded-lg bg-[var(--surface-card-elevated)] border border-[var(--border-sand)]/20 flex items-center justify-center text-[var(--text-secondary)]">
                      <BookOpenText size={20} />
                    </div>
                  </div>
                  <h3 className="title-1 text-[var(--text-primary)]">
                    03 · Review cited findings
                  </h3>
                  <p className="body-6 text-[var(--text-secondary)]">
                    Inspect potential contradictions, amendments, exceptions and
                    unresolved relationships with evidence linked to the
                    original documents.
                  </p>
                </div>
                <div className="p-3 bg-[var(--surface-card-inner)] border border-[var(--border-subtle)] rounded-lg caption-4 font-mono text-[var(--text-metadata)]">
                  Surfaces unresolved questions for human counsel when context
                  is required
                </div>
              </article>
            </div>
          </div>
        </section>

        {/* =====================================================================
            SECTION 5: METHODOLOGY AND PROOF (Strictly from docs/evaluation-methodology.md)
            Unified dark page background (--surface-page) with --surface-card cards
           ===================================================================== */}
        <section
          id="proof"
          className="scroll-mt-24 b7-scroll-reveal opacity-0 translate-y-8 transition-[transform,opacity] duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] bg-[var(--surface-page)] text-[var(--text-primary)] py-20 sm:py-24 px-4 sm:px-6 border-b border-[var(--border-subtle)]"
        >
          <div className="max-w-[1120px] mx-auto space-y-12">
            <div className="max-w-[680px] space-y-3">
              <div className="caption-3 font-mono text-[var(--text-metadata)]">
                EVALUATION METHODOLOGY · DOCS/EVALUATION-METHODOLOGY.MD
              </div>
              <h2 className="heading-3 text-[var(--text-primary)]">
                Designed around a falsifiable legal benchmark.
              </h2>
              <p className="body-6 text-[var(--text-secondary)]">
                Rather than claiming unverified accuracy percentages, STASIS is
                structured around a reproducible experimental protocol comparing
                three distinct architectures on an instrument isolated
                benchmark.
              </p>
            </div>

            {/* Central Experiment: Baseline A, Baseline B, STASIS Structured Approach */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div className="p-6 bg-[var(--surface-card)] border border-[var(--border-card)] hover:border-[var(--border-sand)]/40 transition-colors duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] rounded-2xl space-y-3">
                <div className="caption-3 font-mono text-[var(--text-metadata)]">
                  BASELINE A · PLANNED COMPARISON
                </div>
                <h3 className="title-2 text-[var(--text-primary)]">
                  Direct LLM comparison
                </h3>
                <p className="body-6 text-[var(--text-secondary)]">
                  Direct language model comparison of two raw legal passages
                  without structured claim extraction or explicit temporal date
                  resolution.
                </p>
              </div>

              <div className="p-6 bg-[var(--surface-card)] border border-[var(--border-card)] hover:border-[var(--border-sand)]/40 transition-colors duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] rounded-2xl space-y-3">
                <div className="caption-3 font-mono text-[var(--text-metadata)]">
                  BASELINE B · PLANNED COMPARISON
                </div>
                <h3 className="title-2 text-[var(--text-primary)]">
                  RAG comparison
                </h3>
                <p className="body-6 text-[var(--text-secondary)]">
                  Standard vector retrieval augmented generation followed by
                  direct language model classification over retrieved chunks.
                </p>
              </div>

              <div className="p-6 bg-[var(--surface-card-elevated)] border border-[var(--border-sand)]/35 rounded-2xl space-y-3">
                <div className="caption-3 font-mono text-[var(--highlight-active)]">
                  STASIS STRUCTURED APPROACH
                </div>
                <h3 className="title-2 text-[var(--text-primary)]">
                  Structured claims plus temporal and jurisdictional context
                </h3>
                <p className="body-6 text-[var(--text-secondary)]">
                  Evaluates whether structured legal claim extraction combined
                  with temporal and jurisdictional applicability detects genuine
                  inconsistencies more reliably than Baselines A and B.
                </p>
              </div>
            </div>

            {/* Documented Benchmark Integrity Rules & Testimonial Placeholder */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
              <div className="lg:col-span-7 p-6 bg-[var(--surface-card)] border border-[var(--border-card)] rounded-2xl space-y-4">
                <div className="caption-3 font-mono text-[var(--text-metadata)]">
                  DOCUMENTED BENCHMARK DESIGN & INTEGRITY RULES
                </div>
                <h3 className="title-1 text-[var(--text-primary)]">
                  How evaluation integrity is enforced in the repository
                </h3>
                <ul className="space-y-3 body-6 text-[var(--text-secondary)]">
                  <li className="flex items-start gap-2.5">
                    <span className="font-mono text-[var(--action-primary)]">
                      01
                    </span>
                    <span>
                      <strong className="text-[var(--text-primary)] font-medium">
                        Strict table isolation:
                      </strong>{' '}
                      Benchmark ground truth pairs live in{' '}
                      <code className="font-mono text-[var(--text-secondary)]">
                        data/benchmark/
                      </code>{' '}
                      and the{' '}
                      <code className="font-mono text-[var(--text-secondary)]">
                        benchmark_pairs
                      </code>{' '}
                      table, strictly isolated from model predictions (
                      <code className="font-mono text-[var(--text-secondary)]">
                        model_runs
                      </code>
                      ).
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <span className="font-mono text-[var(--action-primary)]">
                      02
                    </span>
                    <span>
                      <strong className="text-[var(--text-primary)] font-medium">
                        Instrument level split policy:
                      </strong>{' '}
                      Development and test sets are split by legal instrument (
                      <code className="font-mono text-[var(--text-secondary)]">
                        instrument_level_isolation
                      </code>
                      ) to prevent near duplicate provision leakage across
                      splits.
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <span className="font-mono text-[var(--action-primary)]">
                      03
                    </span>
                    <span>
                      <strong className="text-[var(--text-primary)] font-medium">
                        Horizon 1 manifest scope:
                      </strong>{' '}
                      Configured in{' '}
                      <code className="font-mono text-[var(--text-secondary)]">
                        data/benchmark/manifest.json
                      </code>{' '}
                      as version{' '}
                      <code className="font-mono text-[var(--text-secondary)]">
                        0.1.0-horizon1
                      </code>{' '}
                      for India Labour and Employment Law with a planned target
                      of 30 annotated pairs. Empirical benchmark runs are part
                      of the planned evaluation protocol rather than completed
                      production claims.
                    </span>
                  </li>
                </ul>
              </div>

              {/* Mandatory Exact {{testimonial}} Placeholder Card */}
              <div className="lg:col-span-5 p-6 bg-[var(--surface-card)] border border-[var(--border-card)] rounded-2xl flex flex-col justify-between space-y-6">
                <div className="space-y-3">
                  <div className="caption-3 font-mono text-[var(--text-metadata)]">
                    EXTERNAL REVIEWER PLACEHOLDER
                  </div>
                  <p className="body-2 text-[var(--text-secondary)] font-mono">
                    {'{{testimonial}}'}
                  </p>
                </div>
                <div className="pt-4 border-t border-[var(--border-subtle)] flex items-center justify-between gap-3">
                  <span className="caption-4 font-mono text-[var(--text-muted)]">
                    Reserved for verified legal reviewer feedback
                  </span>
                  <button
                    type="button"
                    onClick={() => onEnterWorkspace('multilingual_benchmark')}
                    className="button-xsm py-2 px-3 text-[var(--text-primary)] bg-[var(--surface-card-elevated)] hover:bg-[var(--surface-nav)] border border-[var(--border-sand)]/25 rounded-lg active:scale-[0.98] transition-[transform,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer"
                  >
                    Inspect benchmark schema
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* =====================================================================
            SECTION 6: FAQ (7 Questions in Plain Q&A Form + JSON-LD Schema)
           ===================================================================== */}
        <section
          id="faq"
          className="scroll-mt-24 b7-scroll-reveal opacity-0 translate-y-8 transition-[transform,opacity] duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] bg-[var(--surface-page)] text-[var(--text-primary)] py-20 sm:py-24 px-4 sm:px-6 border-b border-[var(--border-subtle)]"
        >
          <div className="max-w-[1120px] mx-auto grid grid-cols-1 lg:grid-cols-12 gap-10">
            <div className="lg:col-span-5 space-y-3">
              <div className="caption-3 font-mono text-[var(--text-metadata)]">
                FREQUENTLY ASKED QUESTIONS · 7 CORE QUESTIONS
              </div>
              <h2 className="heading-3 text-[var(--text-primary)]">
                Scope, temporal reasoning and verification posture.
              </h2>
              <p className="body-6 text-[var(--text-secondary)]">
                Plain language answers explaining how STASIS processes legal
                instruments, where its boundaries lie, and how it supports human
                legal research.
              </p>
            </div>

            <div className="lg:col-span-7 space-y-3">
              {FAQ_ITEMS.map((item, idx) => {
                const isOpen = openFaqIndex === idx;
                return (
                  <article
                    key={item.question}
                    className="bg-[var(--surface-card)] border border-[var(--border-card)] hover:border-[var(--border-sand)]/40 transition-colors duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] rounded-2xl overflow-hidden"
                  >
                    <button
                      type="button"
                      onClick={() => setOpenFaqIndex(isOpen ? null : idx)}
                      aria-expanded={isOpen}
                      className="w-full p-5 text-left flex items-center justify-between gap-4 cursor-pointer active:scale-[0.98] transition-[transform,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--action-primary)]"
                    >
                      <span className="title-3 text-[var(--text-primary)]">
                        {item.question}
                      </span>
                      <CaretDown
                        size={18}
                        className={`text-[var(--text-secondary)] shrink-0 transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                          isOpen ? 'rotate-180' : 'rotate-0'
                        }`}
                      />
                    </button>
                    {isOpen && (
                      <div className="px-5 pb-5 pt-3 border-t border-[var(--border-subtle)]">
                        <p className="body-6 text-[var(--text-secondary)]">
                          {item.answer}
                        </p>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          </div>
        </section>

        {/* =====================================================================
            SECTION 7: RISK REVERSAL AND FINAL CTA (Identical to Hero CTA)
           ===================================================================== */}
        <section
          aria-label="Join the research preview"
          className="b7-scroll-reveal opacity-0 translate-y-8 transition-[transform,opacity] duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] bg-[var(--surface-elevated)] text-[var(--text-primary)] py-20 sm:py-24 px-4 sm:px-6 border-b border-[var(--border-subtle)]"
        >
          <div className="max-w-[1120px] mx-auto">
            <div className="p-6 sm:p-10 bg-[var(--surface-card)] border border-[var(--border-card)] rounded-3xl space-y-6 max-w-[680px]">
              <div className="caption-3 font-mono text-[var(--text-metadata)]">
                RESEARCH PREVIEW · EVIDENCE BASED ASSISTANCE
              </div>
              <h2 className="heading-3 text-[var(--text-primary)]">
                Examine every statutory relationship with page cited proof.
              </h2>
              <p className="body-6 text-[var(--text-secondary)]">
                STASIS provides evidence based legal research assistance with
                verbatim source passages and does not replace professional legal
                judgment or qualified counsel.
              </p>

              {/* Final CTA Form identical to Hero Primary CTA ("Join the research preview") */}
              <form
                onSubmit={handleFinalPreviewSubmit}
                noValidate
                className="space-y-3 pt-2 max-w-[520px]"
              >
                <label htmlFor="final-preview-email" className="sr-only">
                  Email address for the research preview
                </label>
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                  <input
                    id="final-preview-email"
                    type="email"
                    value={finalEmail}
                    onChange={(e) => {
                      setFinalEmail(e.target.value);
                      if (finalEmailStatus === 'error') {
                        setFinalEmailStatus('idle');
                        setFinalEmailError('');
                      }
                    }}
                    placeholder="researcher@institution.edu"
                    aria-invalid={finalEmailStatus === 'error'}
                    aria-describedby={
                      finalEmailStatus === 'error'
                        ? 'final-email-error'
                        : undefined
                    }
                    className="flex-1 py-2 px-3 body-6 bg-[var(--surface-card-inner)] border border-[var(--border-subtle)] rounded-lg text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--action-primary)]"
                  />
                  <button
                    type="submit"
                    disabled={finalEmailStatus === 'submitting'}
                    className="button-sm py-2 px-3 text-[var(--text-primary)] bg-[var(--action-primary)] hover:opacity-90 disabled:opacity-50 rounded-lg inline-flex items-center justify-center gap-2 shrink-0 active:scale-[0.98] transition-[transform,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--text-primary)]"
                  >
                    <span>
                      {finalEmailStatus === 'submitting'
                        ? 'Joining preview...'
                        : 'Join the research preview'}
                    </span>
                    <ArrowRight size={16} weight="bold" />
                  </button>
                </div>

                {finalEmailStatus === 'error' && (
                  <div
                    id="final-email-error"
                    role="alert"
                    className="flex items-center gap-2 caption-2 text-[var(--action-primary)]"
                  >
                    <WarningCircle size={16} className="shrink-0" />
                    <span>{finalEmailError}</span>
                  </div>
                )}

                {finalEmailStatus === 'success' && (
                  <div
                    role="status"
                    className="p-3 bg-[var(--surface-card-inner)] border border-[var(--border-subtle)] rounded-lg flex items-center gap-2 caption-2 text-[var(--text-secondary)]"
                  >
                    <CheckCircle
                      size={16}
                      className="text-[var(--text-metadata)] shrink-0"
                    />
                    <span>
                      Preview request recorded for{' '}
                      <strong className="font-mono text-[var(--text-primary)]">
                        {finalEmail}
                      </strong>
                      .
                    </span>
                  </div>
                )}
              </form>
            </div>
          </div>
        </section>
      </main>

      {/* =====================================================================
          COMPLETE EDITORIAL FOOTER (Official Logo, Nav Links, Policy Placeholders, Copyright)
         ===================================================================== */}
      <footer className="bg-[var(--bg-dark-0)] text-[var(--text-secondary)] py-12 px-4 sm:px-6 border-t border-[var(--border-subtle)]">
        <div className="max-w-[1120px] mx-auto space-y-8">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-6 pb-8 border-b border-[var(--border-subtle)]">
            <div className="space-y-2">
              <BrandLogo
                size="md"
                onClick={() => scrollToSectionId('hero')}
                ariaLabel="STASIS.ai top of page"
              />
              <p className="caption-2 text-[var(--text-muted)] max-w-[420px]">
                STASIS.ai · Legal intelligence and regulatory reasoning for
                Indian labour and employment law.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-6">
              {NAV_ITEMS.map((link) => (
                <a
                  key={link.id}
                  href={link.href}
                  onClick={(e) => {
                    e.preventDefault();
                    scrollToSectionId(link.id);
                  }}
                  className="caption-1 text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
                >
                  {link.label}
                </a>
              ))}
              <button
                type="button"
                onClick={() => onEnterWorkspace('overview')}
                className="caption-1 text-[var(--action-primary)] hover:text-[var(--text-primary)] transition-colors duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer"
              >
                Interactive workspace
              </button>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 caption-4 text-[var(--text-muted)]">
            <div>
              © {new Date().getFullYear()} STASIS.ai Research Preview. All
              rights reserved.
            </div>
            <div className="flex flex-wrap items-center gap-4 font-mono">
              <button
                type="button"
                onClick={() => setPolicyModal('privacy')}
                className="hover:text-[var(--text-primary)] transition-colors duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer"
              >
                Privacy policy ({'{{privacy_policy}}'})
              </button>
              <span>·</span>
              <button
                type="button"
                onClick={() => setPolicyModal('terms')}
                className="hover:text-[var(--text-primary)] transition-colors duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer"
              >
                Terms of service ({'{{terms_of_service}}'})
              </button>
              <span>·</span>
              <button
                type="button"
                onClick={() => setPolicyModal('404')}
                className="hover:text-[var(--text-primary)] transition-colors duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer"
              >
                404 view
              </button>
              {onReplayIntro && (
                <>
                  <span>·</span>
                  <button
                    type="button"
                    onClick={onReplayIntro}
                    className="hover:text-[var(--text-primary)] transition-colors duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer"
                  >
                    Replay brand opening
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      </footer>

      {/* Policy Placeholder / Branded 404 Dialog */}
      {policyModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="policy-modal-title"
          className="fixed inset-0 z-50 bg-[var(--bg-dark-0)]/80 backdrop-blur-md flex items-center justify-center p-4"
        >
          <div className="max-w-[480px] w-full p-6 bg-[var(--surface-page)] border border-[var(--border-subtle)] rounded-2xl space-y-4">
            <div className="flex items-start justify-between gap-4">
              <div className="space-y-2">
                <BrandLogo size="sm" />
                <h2
                  id="policy-modal-title"
                  className="title-1 text-[var(--text-primary)]"
                >
                  {policyModal === 'privacy' &&
                    'Privacy policy placeholder ({{privacy_policy}})'}
                  {policyModal === 'terms' &&
                    'Terms of service placeholder ({{terms_of_service}})'}
                  {policyModal === '404' &&
                    '404 · Requested legal instrument or route not found'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setPolicyModal(null)}
                aria-label="Close dialog"
                className="p-2 text-[var(--text-secondary)] hover:text-[var(--text-primary)] bg-[var(--surface-card)] rounded-lg active:scale-[0.98] transition-[transform,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <p className="body-6 text-[var(--text-secondary)]">
              {policyModal === 'privacy' &&
                'No production privacy policy has been published yet for the Horizon 1 research preview. Uploaded corpus files in local development remain in gitignored local storage (./storage).'}
              {policyModal === 'terms' &&
                'No production terms of service have been published yet. STASIS.ai is an evidence based legal research tool and does not provide legal advice or establish statutory compliance.'}
              {policyModal === '404' &&
                'The page or provision reference you requested could not be located in the current collection. Return to the landing page or open the interactive workspace.'}
            </p>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setPolicyModal(null)}
                className="button-sm py-2 px-3 text-[var(--text-primary)] bg-[var(--stasis-forest)] rounded-lg active:scale-[0.98] transition-[transform,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer"
              >
                Return to STASIS.ai
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Authentication / Sign-In Modal integrating official BrandLogo */}
      {authModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="auth-modal-title"
          className="fixed inset-0 z-50 bg-[var(--surface-nav)]/85 backdrop-blur-md flex items-center justify-center p-4"
        >
          <div className="max-w-[440px] w-full p-6 bg-[var(--stasis-forest)] border border-[var(--border-forest)] rounded-2xl space-y-6">
            <div className="flex items-start justify-between gap-4">
              <div className="space-y-2">
                <BrandLogo size="md" />
                <h2
                  id="auth-modal-title"
                  className="title-1 text-[var(--text-primary)]"
                >
                  Sign in to STASIS.ai
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setAuthModalOpen(false)}
                aria-label="Close sign in dialog"
                className="p-2 text-[var(--text-secondary)] hover:text-[var(--text-primary)] bg-[var(--stasis-forest-surface)] rounded-lg active:scale-[0.98] transition-[transform,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            {signInSuccess ? (
              <div className="p-4 bg-[var(--stasis-forest-surface)] border border-[var(--text-secondary)]/20 rounded-lg space-y-3">
                <div className="flex items-center gap-2 title-4 text-[var(--text-secondary)]">
                  <CheckCircle size={18} />
                  <span>Verification link sent</span>
                </div>
                <p className="body-6 text-[var(--text-secondary)]">
                  Check{' '}
                  <strong className="font-mono text-[var(--text-primary)]">
                    {signInEmail}
                  </strong>{' '}
                  for your single use research preview session link, or continue
                  directly into the interactive corpus workspace.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setAuthModalOpen(false);
                    onEnterWorkspace('overview');
                  }}
                  className="button-sm py-2 px-3 w-full text-[var(--text-primary)] bg-[var(--action-primary)] rounded-lg active:scale-[0.98] transition-[transform,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer"
                >
                  Continue to interactive workspace
                </button>
              </div>
            ) : (
              <form
                onSubmit={handleSignInSubmit}
                noValidate
                className="space-y-4"
              >
                <div className="space-y-1.5">
                  <label
                    htmlFor="signin-email-input"
                    className="block caption-1 text-[var(--text-secondary)]"
                  >
                    Institutional or work email
                  </label>
                  <input
                    id="signin-email-input"
                    type="email"
                    value={signInEmail}
                    onChange={(e) => {
                      setSignInEmail(e.target.value);
                      setSignInError('');
                    }}
                    placeholder="counsel@chambers.in"
                    className="w-full py-2 px-3 body-6 bg-[var(--surface-nav)] border border-[var(--border-forest)] rounded-lg text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--action-primary)]"
                  />
                  {signInError && (
                    <p
                      role="alert"
                      className="caption-2 text-[var(--action-primary)]"
                    >
                      {signInError}
                    </p>
                  )}
                </div>

                <div className="flex items-center justify-between gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      setAuthModalOpen(false);
                      onEnterWorkspace('overview');
                    }}
                    className="button-xsm py-2 px-3 text-[var(--text-secondary)] bg-[var(--stasis-forest-surface)] border border-[var(--text-secondary)]/20 rounded-lg active:scale-[0.98] transition-[transform,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer"
                  >
                    Explore guest sandbox
                  </button>
                  <button
                    type="submit"
                    className="button-sm py-2 px-3 text-[var(--text-primary)] bg-[var(--action-primary)] rounded-lg inline-flex items-center gap-2 active:scale-[0.98] transition-[transform,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer"
                  >
                    <LockKey size={16} />
                    <span>Send magic link</span>
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
