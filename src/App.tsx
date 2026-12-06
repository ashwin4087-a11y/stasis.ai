import React, { Suspense, lazy, useEffect, useState, useRef } from 'react';
import { stasisApi, toLegalDocument } from './lib/api';
import { pruneDeletedDocumentFromCollections } from './lib/copilotCitationState';
import {
  INITIAL_DOCUMENTS,
  INITIAL_CLAIMS,
  INITIAL_FINDINGS,
  INITIAL_GRAPH_NODES,
  INITIAL_GRAPH_EDGES,
  INITIAL_REGULATORY_CHANGES,
  INITIAL_OBLIGATIONS,
  INITIAL_TEMPORAL_SNAPSHOTS,
  INITIAL_MULTILINGUAL_ITEMS,
  INITIAL_BENCHMARK_PAIRS,
} from './data/indianLabourCorpus';
import {
  LegalDocument,
  LegalClaim,
  LegalFinding,
  ResearchCollection,
  ResearchDomain,
  StatutoryObligation,
} from './types/stasis';
import {
  EditorialLandingView,
  type WorkspaceSectionId,
} from './components/layout/EditorialLandingView';
import { IntroExperience } from './components/intro/IntroExperience';

const WorkspaceOverviewView = lazy(() =>
  import('./components/WorkspaceOverviewView').then((m) => ({
    default: m.WorkspaceOverviewView,
  }))
);
const ComparisonViewer = lazy(() =>
  import('./components/ComparisonViewer').then((m) => ({
    default: m.ComparisonViewer,
  }))
);
const DocumentIntelligenceView = lazy(() =>
  import('./components/DocumentIntelligenceView').then((m) => ({
    default: m.DocumentIntelligenceView,
  }))
);
const KnowledgeGraphView = lazy(() =>
  import('./components/KnowledgeGraphView').then((m) => ({
    default: m.KnowledgeGraphView,
  }))
);
const RegulatoryTemporalObligationsView = lazy(() =>
  import('./components/RegulatoryTemporalObligationsView').then((m) => ({
    default: m.RegulatoryTemporalObligationsView,
  }))
);
const CopilotAndAgentsView = lazy(() =>
  import('./components/CopilotAndAgentsView').then((m) => ({
    default: m.CopilotAndAgentsView,
  }))
);
const MultilingualAndBenchmarkView = lazy(() =>
  import('./components/MultilingualAndBenchmarkView').then((m) => ({
    default: m.MultilingualAndBenchmarkView,
  }))
);
const ArchitectureBlueprintView = lazy(() =>
  import('./components/ArchitectureBlueprintView').then((m) => ({
    default: m.ArchitectureBlueprintView,
  }))
);
import { gsap, useGSAP } from './animations/gsap/gsapConfig';
import { useMotion } from './providers/MotionProvider';
import { MagneticButton } from './components/effects/ReactBitsEffects';
import { BrandLogo } from './components/shared/BrandLogo';
import {
  SquaresFour,
  FileText,
  Scales,
  Warning,
  ChatCircleText,
  Graph,
  ClockCounterClockwise,
  ChartBar,
  HardDrives,
  List,
  X,
  ArrowLeft,
} from '@phosphor-icons/react';

const COLLECTIONS_STORAGE_KEY = 'stasis.researchCollections.v1';

function loadStoredCollections(): ResearchCollection[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(COLLECTIONS_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is ResearchCollection =>
        typeof item === 'object' &&
        item !== null &&
        typeof (item as ResearchCollection).id === 'string' &&
        typeof (item as ResearchCollection).name === 'string' &&
        ((item as ResearchCollection).domain === 'legal' ||
          (item as ResearchCollection).domain === 'academic') &&
        Array.isArray((item as ResearchCollection).documentIds) &&
        typeof (item as ResearchCollection).createdAt === 'string'
    );
  } catch {
    return [];
  }
}

export default function App() {
  const [viewMode, setViewMode] = useState<'landing' | 'workspace'>('landing');
  const [activeSection, setActiveSection] =
    useState<WorkspaceSectionId>('overview');
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState<boolean>(false);
  const [introKey, setIntroKey] = useState<number>(0);
  const [forceReplayIntro, setForceReplayIntro] = useState<boolean>(false);

  const [documents, setDocuments] =
    useState<LegalDocument[]>(INITIAL_DOCUMENTS);
  const [claims, setClaims] = useState<LegalClaim[]>(INITIAL_CLAIMS);
  const [findings, setFindings] = useState<LegalFinding[]>(INITIAL_FINDINGS);
  const [selectedFindingId, setSelectedFindingId] = useState<string>(
    INITIAL_FINDINGS[0]?.id || 'FND-001'
  );
  const [obligations, setObligations] =
    useState<StatutoryObligation[]>(INITIAL_OBLIGATIONS);
  const [collections, setCollections] =
    useState<ResearchCollection[]>(loadStoredCollections);
  const [activeCollectionId, setActiveCollectionId] = useState<string | null>(
    null
  );
  const [backendLoadError, setBackendLoadError] = useState<string | null>(null);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        COLLECTIONS_STORAGE_KEY,
        JSON.stringify(collections)
      );
    } catch {
      // Ignore storage quota or private-mode restrictions.
    }
  }, [collections]);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const response = await stasisApi.listDocuments();
        if (!active) return;
        setBackendLoadError(null);
        if (!Array.isArray(response.items) || response.items.length === 0) {
          return;
        }
        const persisted = response.items.map(toLegalDocument);
        setDocuments((prev) => {
          const prevById = new Map(prev.map((doc) => [doc.id, doc]));
          const hydrated = persisted.map((doc) => {
            const existing = prevById.get(doc.id);
            if (existing && existing.provisions.length > 0 && doc.provisions.length === 0) {
              return { ...doc, provisions: existing.provisions };
            }
            return doc;
          });
          const hydratedIds = new Set(hydrated.map((doc) => doc.id));
          return [...hydrated, ...prev.filter((doc) => !hydratedIds.has(doc.id))];
        });
      } catch (err) {
        if (!active) return;
        setBackendLoadError(
          err instanceof Error
            ? err.message
            : 'Could not reach the local FastAPI backend.'
        );
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const { prefersReducedMotion, scrollToTop } = useMotion();
  const mainViewportRef = useRef<HTMLDivElement | null>(null);

  useGSAP(
    () => {
      if (prefersReducedMotion || !mainViewportRef.current) return;
      gsap.fromTo(
        mainViewportRef.current,
        { opacity: 0, y: 12 },
        {
          opacity: 1,
          y: 0,
          duration: 0.5,
          clearProps: 'transform',
        }
      );
    },
    { dependencies: [activeSection, viewMode, prefersReducedMotion] }
  );

  const handleEnterWorkspace = (targetSection?: WorkspaceSectionId) => {
    if (targetSection) {
      setActiveSection(targetSection);
    }
    setViewMode('workspace');
    setMobileSidebarOpen(false);
    scrollToTop();
  };

  const handleSelectWorkspaceSection = (section: WorkspaceSectionId) => {
    setActiveSection(section);
    setMobileSidebarOpen(false);
    scrollToTop();
  };

  const handleUpdateFindingStatus = (
    id: string,
    status: LegalFinding['reviewStatus'],
    notes?: string
  ) => {
    setFindings((prev) =>
      prev.map((f) =>
        f.id === id
          ? { ...f, reviewStatus: status, reviewerNotes: notes ?? f.reviewerNotes }
          : f
      )
    );
  };

  const handleAddClaim = (newClaim: LegalClaim) => {
    setClaims((prev) => [newClaim, ...prev]);
  };

  const handleAddDocument = (newDoc: LegalDocument) => {
    setDocuments((prev) => {
      const existing = prev.find((document) => document.id === newDoc.id);
      const mergedDoc =
        existing && existing.provisions.length > 0 && newDoc.provisions.length === 0
          ? { ...newDoc, provisions: existing.provisions }
          : newDoc;
      return [
        mergedDoc,
        ...prev.filter((document) => document.id !== newDoc.id),
      ];
    });
  };

  const handleAddFinding = (newFinding: LegalFinding) => {
    setFindings((prev) => [
      newFinding,
      ...prev.filter((item) => item.id !== newFinding.id),
    ]);
    setSelectedFindingId(newFinding.id);
  };

  const handleDeleteDocument = async (documentId: string) => {
    await stasisApi.deleteDocument(documentId);
    setDocuments((prev) => prev.filter((document) => document.id !== documentId));
    setCollections((prev) =>
      pruneDeletedDocumentFromCollections(prev, documentId)
    );
    setFindings((prev) => {
      const remaining = prev.filter(
        (item) =>
          item.documentA.docId !== documentId &&
          item.documentB.docId !== documentId
      );
      if (
        remaining.length > 0 &&
        !remaining.some((item) => item.id === selectedFindingId)
      ) {
        setSelectedFindingId(remaining[0].id);
      }
      return remaining;
    });
  };

  const handleCreateCollection = (input: {
    name: string;
    domain: ResearchDomain;
    documentIds: string[];
  }): ResearchCollection => {
    const newCollection: ResearchCollection = {
      id: `COL-${Date.now()}`,
      name: input.name.trim(),
      domain: input.domain,
      documentIds: Array.from(new Set(input.documentIds)),
      createdAt: new Date().toISOString(),
    };
    setCollections((prev) => [newCollection, ...prev]);
    setActiveCollectionId(newCollection.id);
    return newCollection;
  };

  const handleToggleCollectionDocument = (
    collectionId: string,
    documentId: string
  ) => {
    setCollections((prev) =>
      prev.map((col) => {
        if (col.id !== collectionId) return col;
        const exists = col.documentIds.includes(documentId);
        return {
          ...col,
          documentIds: exists
            ? col.documentIds.filter((id) => id !== documentId)
            : [...col.documentIds, documentId],
        };
      })
    );
  };

  const handleDeleteCollection = (collectionId: string) => {
    setCollections((prev) => prev.filter((col) => col.id !== collectionId));
    setActiveCollectionId((prev) => (prev === collectionId ? null : prev));
  };

  const handleOpenCollectionInCopilot = (collectionId: string) => {
    setActiveCollectionId(collectionId);
    handleSelectWorkspaceSection('research');
  };

  const handleUpdateObligationsWithAudit = (
    auditResults: {
      obligationId: string;
      status:
        | 'Potential Gap Identified'
        | 'Aligned in Provided Policy'
        | 'Not Found in Provided Policy';
      policyExcerpt: string;
      gapExplanation: string;
    }[]
  ) => {
    setObligations((prev) =>
      prev.map((obl) => {
        const match = auditResults.find((r) => r.obligationId === obl.id);
        if (!match) return obl;
        return {
          ...obl,
          policyComparisonResult: {
            status: match.status,
            policyExcerpt: match.policyExcerpt,
            gapExplanation: match.gapExplanation,
          },
        };
      })
    );
  };

  const handleReplayIntro = () => {
    scrollToTop();
    setForceReplayIntro(true);
    setIntroKey((prev) => prev + 1);
  };

  if (viewMode === 'landing') {
    return (
      <>
        <IntroExperience
          key={introKey}
          forcePlay={forceReplayIntro}
          onComplete={() => setForceReplayIntro(false)}
        />
        <EditorialLandingView
          onEnterWorkspace={handleEnterWorkspace}
          documentCount={documents.length}
          claimCount={claims.length}
          findingCount={findings.length}
          onReplayIntro={handleReplayIntro}
        />
      </>
    );
  }

  const primaryNavItems: {
    id: WorkspaceSectionId;
    label: string;
    icon: React.FC<{ size?: number; className?: string }>;
    badgeCount?: number;
  }[] = [
    {
      id: 'overview',
      label: 'Workspace',
      icon: SquaresFour,
    },
    {
      id: 'documents',
      label: 'Document intelligence',
      icon: FileText,
      badgeCount: documents.length,
    },
    {
      id: 'comparison',
      label: 'Document comparison',
      icon: Scales,
    },
    {
      id: 'research',
      label: 'Research copilot',
      icon: ChatCircleText,
    },
  ];

  const secondaryNavItems: {
    id: WorkspaceSectionId;
    label: string;
    icon: React.FC<{ size?: number; className?: string }>;
    badgeCount?: number;
  }[] = [
    {
      id: 'findings',
      label: 'Findings explorer',
      icon: Warning,
      badgeCount: findings.length,
    },
    {
      id: 'graph',
      label: 'Knowledge graph',
      icon: Graph,
    },
    {
      id: 'temporal_compliance',
      label: 'Regulatory & temporal',
      icon: ClockCounterClockwise,
    },
    {
      id: 'multilingual_benchmark',
      label: 'Benchmark & gazette OCR',
      icon: ChartBar,
    },
    {
      id: 'architecture',
      label: 'Architecture baseline',
      icon: HardDrives,
    },
  ];

  const activeCollection =
    collections.find((col) => col.id === activeCollectionId) || null;

  const getSectionLabel = (section: WorkspaceSectionId) => {
    const found =
      primaryNavItems.find((i) => i.id === section) ||
      secondaryNavItems.find((i) => i.id === section);
    return found?.label || 'Workspace';
  };

  const isCopilotViewport = activeSection === 'research';

  return (
    <div
      className={`bg-[var(--surface-page)] text-[var(--text-primary)] flex overflow-x-hidden ${
        isCopilotViewport ? 'h-[100dvh] overflow-hidden' : 'min-h-screen'
      }`}
    >
      {/* Skip to content link (B10 requirement) */}
      <a
        href="#workspace-main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-50 focus:bg-[var(--surface-forest)] focus:text-[var(--text-primary)] focus:py-2 focus:px-3 focus:rounded-lg focus:border focus:border-[var(--action-primary)] button-sm"
      >
        Skip to workspace content
      </a>

      {/* Dashboard Sidebar (Deep Forest Navigation hierarchy with Sand Beige active indicator) */}
      <aside
        aria-label="Workspace navigation"
        className={`fixed inset-y-0 left-0 z-40 w-[264px] bg-[var(--surface-nav)] text-[var(--text-primary)] border-r border-[var(--border-forest)] flex flex-col justify-between transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] lg:static lg:translate-x-0 shrink-0 ${
          isCopilotViewport ? 'h-full overflow-y-auto' : ''
        } ${
          mobileSidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="p-6 space-y-6">
          {/* Official BrandLogo Lockup */}
          <div className="flex items-center justify-between pb-4 border-b border-[var(--border-forest)]">
            <div className="space-y-1">
              <BrandLogo
                size="md"
                onClick={() => {
                  setViewMode('landing');
                  scrollToTop();
                }}
                ariaLabel="Return to STASIS.ai landing page"
              />
              <div className="caption-4 font-mono text-[var(--text-secondary)]">
                Evidence-grounded intelligence
              </div>
            </div>
            <button
              type="button"
              onClick={() => setMobileSidebarOpen(false)}
              className="lg:hidden p-2 text-[var(--text-secondary)] hover:text-[var(--text-primary)] bg-[var(--surface-forest)] rounded-lg active:scale-[0.98] transition-[transform,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer"
              aria-label="Close navigation menu"
            >
              <X size={18} />
            </button>
          </div>

          {/* Primary Navigation */}
          <div className="space-y-2">
            <div className="px-2 caption-4 font-mono text-[var(--text-metadata)]">
              PRIMARY RESEARCH
            </div>
            <nav aria-label="Primary modules" className="space-y-1">
              {primaryNavItems.map((item) => {
                const Icon = item.icon;
                const isActive = activeSection === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-current={isActive ? 'page' : undefined}
                    onClick={() => handleSelectWorkspaceSection(item.id)}
                    className={`w-full flex items-center justify-between py-2 px-3 rounded-lg button-xsm active:scale-[0.98] transition-[transform,opacity,background-color,border-color] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--action-primary)] ${
                      isActive
                        ? 'bg-[var(--surface-forest)] text-[var(--text-primary)] border border-[var(--border-sand)]/40'
                        : 'text-[var(--text-secondary)]/85 hover:bg-[var(--surface-forest)]/60 hover:text-[var(--text-primary)] border border-transparent'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className={`w-1.5 h-1.5 rounded-full transition-colors duration-300 ${
                          isActive ? 'bg-[var(--border-sand)]' : 'bg-transparent'
                        }`}
                      />
                      <Icon
                        size={16}
                        className={
                          isActive
                            ? 'text-[var(--border-sand)]'
                            : 'text-[var(--text-metadata)]'
                        }
                      />
                      <span className="whitespace-nowrap">{item.label}</span>
                    </div>
                    {item.badgeCount !== undefined && (
                      <span className="caption-4 font-mono text-[var(--text-secondary)]">
                        {item.badgeCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
          </div>

          {/* Secondary Navigation */}
          <div className="pt-4 border-t border-[var(--border-forest)] space-y-2">
            <div className="px-2 caption-4 font-mono text-[var(--text-metadata)]">
              ADVANCED MODULES
            </div>
            <nav aria-label="Advanced modules" className="space-y-1">
              {secondaryNavItems.map((item) => {
                const Icon = item.icon;
                const isActive = activeSection === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-current={isActive ? 'page' : undefined}
                    onClick={() => handleSelectWorkspaceSection(item.id)}
                    className={`w-full flex items-center justify-between py-2 px-3 rounded-lg button-xsm active:scale-[0.98] transition-[transform,opacity,background-color,border-color] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--action-primary)] ${
                      isActive
                        ? 'bg-[var(--surface-forest)] text-[var(--text-primary)] border border-[var(--border-sand)]/40'
                        : 'text-[var(--text-secondary)]/85 hover:bg-[var(--surface-forest)]/60 hover:text-[var(--text-primary)] border border-transparent'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className={`w-1.5 h-1.5 rounded-full transition-colors duration-300 ${
                          isActive ? 'bg-[var(--border-sand)]' : 'bg-transparent'
                        }`}
                      />
                      <Icon
                        size={16}
                        className={
                          isActive
                            ? 'text-[var(--border-sand)]'
                            : 'text-[var(--text-metadata)]'
                        }
                      />
                      <span className="whitespace-nowrap">{item.label}</span>
                    </div>
                    {item.badgeCount !== undefined && (
                      <span className="caption-4 font-mono text-[var(--text-secondary)]">
                        {item.badgeCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
          </div>
        </div>

        {/* Sidebar Footer */}
        <div className="p-6 border-t border-[var(--border-forest)] space-y-3 bg-[var(--surface-nav)]">
          <div className="caption-4 font-mono text-[var(--text-secondary)] space-y-1">
            <div className="text-[var(--text-metadata)] font-semibold">
              {activeCollection ? 'ACTIVE COLLECTION' : 'WORKSPACE SCOPE'}
            </div>
            <div className="truncate text-[var(--text-primary)]">
              {activeCollection
                ? `${activeCollection.name} (${activeCollection.domain})`
                : `${documents.length} documents · ${collections.length} collections`}
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              setViewMode('landing');
              scrollToTop();
            }}
            className="w-full py-2 px-3 button-xsm text-[var(--text-secondary)] bg-[var(--surface-forest)] hover:bg-[var(--surface-forest-elevated)] border border-[var(--border-forest)] rounded-lg active:scale-[0.98] transition-[transform,opacity,background-color] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] flex items-center justify-center gap-2 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--action-primary)]"
          >
            <ArrowLeft size={14} />
            <span>Return to landing page</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area on Approved Dark Background (--surface-page: #181818) */}
      <div
        className={`flex-1 flex flex-col min-w-0 ${
          isCopilotViewport ? 'min-h-0 h-full overflow-hidden' : ''
        }`}
      >
        {!isCopilotViewport && (
          <header className="sticky top-0 z-30 flex items-center justify-between gap-4 px-6 py-3 bg-[var(--surface-nav)]/95 backdrop-blur-md border-b border-[var(--border-forest)]">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setMobileSidebarOpen(true)}
                className="lg:hidden p-2 text-[var(--text-primary)] bg-[var(--surface-forest)] border border-[var(--border-forest)] rounded-lg active:scale-[0.98] transition-[transform,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer"
                aria-label="Open navigation menu"
              >
                <List size={16} />
              </button>
              <div className="lg:hidden">
                <BrandLogo
                  size="sm"
                  onClick={() => handleSelectWorkspaceSection('overview')}
                  ariaLabel="Workspace overview"
                />
              </div>
              <div className="hidden sm:flex items-center gap-2.5">
                <strong className="title-4 text-[var(--text-primary)]">
                  {getSectionLabel(activeSection)}
                </strong>
                {activeCollection && (
                  <span className="px-2 py-0.5 rounded-md bg-[var(--surface-forest)] border border-[var(--border-sand)]/30 caption-4 font-mono text-[var(--text-secondary)]">
                    {activeCollection.name} · {activeCollection.domain}
                  </span>
                )}
              </div>
            </div>

            <div className="flex items-center gap-3 shrink-0">
              <span className="hidden md:inline-block caption-4 font-mono text-[var(--text-metadata)]">
                {documents.length} docs · {collections.length} collections
              </span>
              <MagneticButton
                type="button"
                onClick={() => handleSelectWorkspaceSection('research')}
                className="button-xsm py-2 px-3 text-[var(--text-primary)] bg-[var(--action-primary)] hover:opacity-90 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
              >
                Open copilot
              </MagneticButton>
            </div>
          </header>
        )}

        {/* Active Workspace Screen Viewport */}
        <main
          id="workspace-main-content"
          ref={mainViewportRef}
          className={
            isCopilotViewport
              ? 'flex-1 min-h-0 flex flex-col overflow-hidden w-full'
              : 'flex-1 max-w-[1320px] w-full mx-auto px-4 sm:px-6 py-8'
          }
        >
          {backendLoadError && !isCopilotViewport && (
            <div
              role="status"
              className="mb-6 p-3.5 rounded-xl bg-[var(--surface-card)] border border-[var(--border-card)] flex flex-wrap items-center justify-between gap-3 caption-2 text-[var(--text-secondary)]"
            >
              <span>
                <strong className="text-[var(--text-primary)]">
                  Backend connection unavailable:
                </strong>{' '}
                {backendLoadError} Showing illustrative static corpus items until FastAPI is reachable.
              </span>
              <button
                type="button"
                onClick={() => setBackendLoadError(null)}
                className="button-xsm py-1 px-2.5 rounded-md bg-[var(--surface-card-inset)] border border-[var(--border-subtle)] text-[var(--text-primary)] cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          )}

          <Suspense
            fallback={
              <div
                role="status"
                aria-label="Loading workspace module"
                className="p-6 rounded-2xl bg-[var(--surface-card)] border border-[var(--border-card)] space-y-3 animate-pulse"
              >
                <div className="h-5 w-48 rounded bg-[var(--surface-card-elevated)]" />
                <div className="h-4 w-full max-w-xl rounded bg-[var(--surface-card-inset)]" />
                <div className="h-32 w-full rounded-xl bg-[var(--surface-card-inset)]" />
              </div>
            }
          >
            {activeSection === 'overview' && (
              <WorkspaceOverviewView
                documents={documents}
                collections={collections}
                claims={claims}
                findings={findings}
                obligations={obligations}
                regulatoryChanges={INITIAL_REGULATORY_CHANGES}
                onNavigate={handleSelectWorkspaceSection}
              />
            )}

            {activeSection === 'documents' && (
              <DocumentIntelligenceView
                documents={documents}
                claims={claims}
                collections={collections}
                activeCollectionId={activeCollectionId}
                onAddClaim={handleAddClaim}
                onAddDocument={handleAddDocument}
                onDeleteDocument={handleDeleteDocument}
                onCreateCollection={handleCreateCollection}
                onToggleCollectionDocument={handleToggleCollectionDocument}
                onDeleteCollection={handleDeleteCollection}
                onOpenCollectionInCopilot={handleOpenCollectionInCopilot}
              />
            )}

            {activeSection === 'comparison' && (
              <ComparisonViewer
                documents={documents}
                findings={findings}
                selectedFindingId={selectedFindingId}
                onSelectFindingId={setSelectedFindingId}
                onAddFinding={handleAddFinding}
                onAddDocument={handleAddDocument}
                onUpdateFindingStatus={handleUpdateFindingStatus}
                mode="comparison"
              />
            )}

            {activeSection === 'findings' && (
              <ComparisonViewer
                documents={documents}
                findings={findings}
                selectedFindingId={selectedFindingId}
                onSelectFindingId={setSelectedFindingId}
                onAddFinding={handleAddFinding}
                onAddDocument={handleAddDocument}
                onUpdateFindingStatus={handleUpdateFindingStatus}
                mode="findings"
                onOpenInComparison={(findingId) => {
                  setSelectedFindingId(findingId);
                  handleSelectWorkspaceSection('comparison');
                }}
              />
            )}

            {activeSection === 'research' && (
              <CopilotAndAgentsView
                documents={documents}
                collections={collections}
                activeCollectionId={activeCollectionId}
                onSelectCollection={setActiveCollectionId}
                onOpenMobileSidebar={() => setMobileSidebarOpen(true)}
              />
            )}

            {activeSection === 'graph' && (
              <KnowledgeGraphView
                nodes={INITIAL_GRAPH_NODES}
                edges={INITIAL_GRAPH_EDGES}
              />
            )}

            {activeSection === 'temporal_compliance' && (
              <RegulatoryTemporalObligationsView
                regulatoryChanges={INITIAL_REGULATORY_CHANGES}
                obligations={obligations}
                temporalSnapshots={INITIAL_TEMPORAL_SNAPSHOTS}
                onUpdateObligationsWithAudit={handleUpdateObligationsWithAudit}
              />
            )}

            {activeSection === 'multilingual_benchmark' && (
              <MultilingualAndBenchmarkView
                multilingualItems={INITIAL_MULTILINGUAL_ITEMS}
                benchmarkPairs={INITIAL_BENCHMARK_PAIRS}
              />
            )}

            {activeSection === 'architecture' && <ArchitectureBlueprintView />}
          </Suspense>
        </main>

        {/* Institutional Legal Posture Footer with Official BrandLogo (omitted in full-viewport Copilot mode) */}
        {!isCopilotViewport && (
          <footer className="mt-12 border-t border-[var(--border-subtle)] bg-[var(--surface-footer)] px-6 py-4 caption-2 text-[var(--text-secondary)]">
            <div className="max-w-[1320px] mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <BrandLogo
                  size="sm"
                  onClick={() => {
                    setViewMode('landing');
                    scrollToTop();
                  }}
                />
                <span>
                  Evidence-grounded research intelligence workspace
                </span>
              </div>
              <div className="text-[var(--text-muted)]">
                Verification notice: STASIS identifies potential inconsistencies with page cited evidence; it does not determine legal validity or replace professional legal counsel.
              </div>
            </div>
          </footer>
        )}
      </div>
    </div>
  );
}

