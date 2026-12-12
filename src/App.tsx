import React, { Suspense, lazy, useEffect, useState } from 'react';
import {
  registerUnauthorizedHandler,
  stasisApi,
  toLegalDocument,
} from './lib/api';
import { pruneDeletedDocumentFromCollections } from './lib/copilotCitationState';
import {
  NormalAppRoute,
  resolveNormalAppRoute,
} from './lib/normalRouting';
import { EditorialLandingView } from './components/layout/EditorialLandingView';
import { EvaluatorLogin } from './components/EvaluatorLogin';
import {
  INITIAL_DOCUMENTS,
  INITIAL_CLAIMS,
  INITIAL_FINDINGS,
  INITIAL_REGULATORY_CHANGES,
  INITIAL_OBLIGATIONS,
  INITIAL_TEMPORAL_SNAPSHOTS,
} from './data/indianLabourCorpus';
import {
  LegalDocument,
  LegalClaim,
  LegalFinding,
  ResearchCollection,
  ResearchDomain,
  StatutoryObligation,
  WorkspaceSectionId,
} from './types/stasis';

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
const CopilotAndAgentsView = lazy(() =>
  import('./components/CopilotAndAgentsView').then((m) => ({
    default: m.CopilotAndAgentsView,
  }))
);
const SecondaryToolsView = lazy(() =>
  import('./components/SecondaryToolsView').then((m) => ({
    default: m.SecondaryToolsView,
  }))
);
const ArchitectureBlueprintView = lazy(() =>
  import('./components/ArchitectureBlueprintView').then((m) => ({
    default: m.ArchitectureBlueprintView,
  }))
);
import { useMotion } from './providers/MotionProvider';
import { BrandLogo } from './components/shared/BrandLogo';
import {
  FileText,
  Scales,
  ChatCircleText,
  Wrench,
  Pulse,
  List,
  SignOut,
  X,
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
  const [activeSection, setActiveSection] =
    useState<WorkspaceSectionId>('documents');
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState<boolean>(false);

  // Live backend PDFs and session outputs are strictly separated from static demonstration fixtures.
  const [liveDocuments, setLiveDocuments] = useState<LegalDocument[]>([]);
  const [liveClaims, setLiveClaims] = useState<LegalClaim[]>([]);
  const [liveFindings, setLiveFindings] = useState<LegalFinding[]>([]);
  const [showSampleCorpus, setShowSampleCorpus] = useState<boolean>(false);
  const [selectedFindingId, setSelectedFindingId] = useState<string>('');
  const [obligations, setObligations] =
    useState<StatutoryObligation[]>(INITIAL_OBLIGATIONS);
  const [collections, setCollections] =
    useState<ResearchCollection[]>(loadStoredCollections);
  const [activeCollectionId, setActiveCollectionId] = useState<string | null>(
    null
  );
  const [backendLoadError, setBackendLoadError] = useState<string | null>(null);
  const [authStatus, setAuthStatus] = useState<
    'checking' | 'login_required' | 'authenticated'
  >('checking');
  const [evaluatorMode, setEvaluatorMode] = useState<boolean>(false);
  const [sessionRole, setSessionRole] = useState<'evaluator' | null>(null);
  const [normalRoute, setNormalRoute] = useState<NormalAppRoute>(() =>
    typeof window !== 'undefined'
      ? resolveNormalAppRoute(window.location.pathname)
      : 'landing'
  );
  const isEvaluator = evaluatorMode && sessionRole === 'evaluator';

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

  const syncLiveDocuments = async () => {
    const response = await stasisApi.listDocuments();
    if (!Array.isArray(response.items)) {
      return;
    }
    const persisted = response.items.map(toLegalDocument);
    setLiveDocuments((prev) => {
      const prevById = new Map(prev.map((doc) => [doc.id, doc]));
      return persisted.map((doc) => {
        const existing = prevById.get(doc.id);
        if (existing && existing.provisions.length > 0 && doc.provisions.length === 0) {
          return { ...doc, provisions: existing.provisions };
        }
        return doc;
      });
    });
  };

  useEffect(() => {
    registerUnauthorizedHandler(() => {
      setSessionRole(null);
      setLiveDocuments([]);
      setAuthStatus('login_required');
      if (typeof window !== 'undefined' && window.location.pathname !== '/login') {
        window.history.replaceState(null, '', '/login');
      }
    });
    return () => registerUnauthorizedHandler(null);
  }, []);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const session = await stasisApi.getAuthSession();
        if (!active) return;
        setEvaluatorMode(session.evaluatorMode);
        setSessionRole(session.role);
        if (session.evaluatorMode && session.role !== 'evaluator') {
          setAuthStatus('login_required');
          if (typeof window !== 'undefined' && window.location.pathname !== '/login') {
            window.history.replaceState(null, '', '/login');
          }
          return;
        }
        setAuthStatus('authenticated');
        await syncLiveDocuments();
        if (!active) return;
        setBackendLoadError(null);
      } catch (err) {
        if (!active) return;
        setAuthStatus('authenticated');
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

  const handleEvaluatorLogin = async (password: string) => {
    const result = await stasisApi.loginEvaluator(password);
    setEvaluatorMode(true);
    setSessionRole(result.role === 'evaluator' ? 'evaluator' : null);
    setAuthStatus('authenticated');
    if (typeof window !== 'undefined' && window.location.pathname === '/login') {
      window.history.replaceState(null, '', '/');
    }
    try {
      await syncLiveDocuments();
      setBackendLoadError(null);
    } catch (err) {
      setBackendLoadError(
        err instanceof Error
          ? err.message
          : 'Could not reach the local FastAPI backend.'
      );
    }
  };

  const handleEvaluatorLogout = async () => {
    try {
      await stasisApi.logoutEvaluator();
    } catch {
      // Ignore network errors while clearing client session state.
    }
    setSessionRole(null);
    setLiveDocuments([]);
    setAuthStatus('login_required');
    if (typeof window !== 'undefined' && window.location.pathname !== '/login') {
      window.history.replaceState(null, '', '/login');
    }
  };

  const { scrollToTop, setSmoothScrollEnabled } = useMotion();

  useEffect(() => {
    const isLandingActive =
      !evaluatorMode &&
      authStatus === 'authenticated' &&
      normalRoute === 'landing';
    setSmoothScrollEnabled(isLandingActive);
  }, [authStatus, evaluatorMode, normalRoute, setSmoothScrollEnabled]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handlePopState = () => {
      setNormalRoute(resolveNormalAppRoute(window.location.pathname));
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const handleEnterWorkspace = () => {
    if (
      typeof window !== 'undefined' &&
      resolveNormalAppRoute(window.location.pathname) !== 'workspace'
    ) {
      window.history.pushState(null, '', '/workspace');
    }
    setNormalRoute('workspace');
    scrollToTop();
  };

  const handleReturnToLanding = () => {
    if (typeof window !== 'undefined' && window.location.pathname !== '/') {
      window.history.pushState(null, '', '/');
    }
    setNormalRoute('landing');
    setMobileSidebarOpen(false);
    scrollToTop();
  };

  const handleSelectWorkspaceSection = (section: WorkspaceSectionId) => {
    if (isEvaluator && section === 'tools') {
      return;
    }
    setActiveSection(section);
    setMobileSidebarOpen(false);
    scrollToTop();
  };

  const handleUpdateFindingStatus = (
    id: string,
    status: LegalFinding['reviewStatus'],
    notes?: string
  ) => {
    setLiveFindings((prev) =>
      prev.map((f) =>
        f.id === id
          ? { ...f, reviewStatus: status, reviewerNotes: notes ?? f.reviewerNotes }
          : f
      )
    );
  };

  const handleAddClaim = (newClaim: LegalClaim) => {
    setLiveClaims((prev) => [newClaim, ...prev]);
  };

  const handleAddDocument = (newDoc: LegalDocument) => {
    if (newDoc.type !== 'Uploaded PDF') return;
    setLiveDocuments((prev) => {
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
    void syncLiveDocuments().catch(() => {});
  };

  const handleAddFinding = (newFinding: LegalFinding) => {
    setLiveFindings((prev) => [
      newFinding,
      ...prev.filter((item) => item.id !== newFinding.id),
    ]);
    setSelectedFindingId(newFinding.id);
  };

  const handleDeleteDocument = async (documentId: string) => {
    await stasisApi.deleteDocument(documentId);
    setLiveDocuments((prev) =>
      prev.filter((document) => document.id !== documentId)
    );
    void syncLiveDocuments().catch(() => {});
    setCollections((prev) =>
      pruneDeletedDocumentFromCollections(prev, documentId)
    );
    setLiveFindings((prev) => {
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

  const handleOpenDocumentInCopilot = (doc: LegalDocument) => {
    if (doc.type === 'Uploaded PDF') {
      setActiveCollectionId(null);
    }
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

  const uploadedDocumentCount = liveDocuments.length;

  const primaryNavItems: {
    id: WorkspaceSectionId;
    label: string;
    icon: React.FC<{ size?: number; className?: string }>;
    badgeCount?: number;
  }[] = [
    {
      id: 'documents',
      label: 'Documents',
      icon: FileText,
      badgeCount: uploadedDocumentCount,
    },
    {
      id: 'research',
      label: 'Copilot',
      icon: ChatCircleText,
    },
    {
      id: 'comparison',
      label: 'Comparison',
      icon: Scales,
      badgeCount: liveFindings.length > 0 ? liveFindings.length : undefined,
    },
  ];

  const secondaryNavItems: {
    id: WorkspaceSectionId;
    label: string;
    icon: React.FC<{ size?: number; className?: string }>;
  }[] = [
    ...(!isEvaluator
      ? [
          {
            id: 'tools' as const,
            label: 'Legal Tools',
            icon: Wrench,
          },
        ]
      : []),
    {
      id: 'system',
      label: 'System Status',
      icon: Pulse,
    },
  ];

  const activeCollection =
    collections.find((col) => col.id === activeCollectionId) || null;

  const getSectionLabel = (section: WorkspaceSectionId) => {
    const found =
      primaryNavItems.find((i) => i.id === section) ||
      secondaryNavItems.find((i) => i.id === section);
    return found?.label || 'Documents';
  };

  const isCopilotViewport = activeSection === 'research';

  if (authStatus === 'checking') {
    return (
      <div className="min-h-screen bg-[var(--surface-page)] text-[var(--text-primary)] flex items-center justify-center p-6">
        <div
          role="status"
          className="px-5 py-3 rounded-xl bg-[var(--surface-card)] border border-[var(--border-card)] caption-2 text-[var(--text-secondary)]"
        >
          Checking session...
        </div>
      </div>
    );
  }

  if (authStatus === 'login_required') {
    return <EvaluatorLogin onLogin={handleEvaluatorLogin} />;
  }

  if (!evaluatorMode && normalRoute === 'landing') {
    return <EditorialLandingView onOpenWorkspace={handleEnterWorkspace} />;
  }

  if (!evaluatorMode && normalRoute === 'not_found') {
    const requestedPath =
      typeof window !== 'undefined' ? window.location.pathname : '/';
    return (
      <div className="min-h-screen bg-[var(--surface-page)] text-[var(--text-primary)] flex items-center justify-center p-6">
        <div className="max-w-[480px] w-full p-6 bg-[var(--surface-card)] border border-[var(--border-card)] rounded-2xl space-y-5 shadow-sm">
          <div className="p-4 rounded-xl bg-[var(--surface-nav)] border border-[var(--border-forest)] flex items-center justify-between gap-3">
            <BrandLogo size="md" onClick={handleReturnToLanding} ariaLabel="STASIS.ai home" />
            <span className="caption-4 font-mono px-2.5 py-1 rounded-md bg-[var(--surface-forest)] border border-[var(--accent-gold)]/50 text-[var(--text-on-dark)]">
              404 NOT FOUND
            </span>
          </div>
          <div className="space-y-2">
            <h1 className="heading-4 text-[var(--text-primary)]">
              Page not found
            </h1>
            <p className="body-6 text-[var(--text-secondary)]">
              The requested route{' '}
              <code className="font-mono px-1.5 py-0.5 rounded bg-[var(--surface-card-inset)] border border-[var(--border-card)] text-[var(--text-primary)]">
                {requestedPath}
              </code>{' '}
              does not exist in STASIS.ai.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              onClick={handleReturnToLanding}
              className="button-sm py-2 px-4 rounded-lg bg-[var(--action-primary)] hover:bg-[var(--surface-forest-elevated)] text-[var(--text-on-dark)] cursor-pointer"
            >
              Return to homepage
            </button>
            <button
              type="button"
              onClick={handleEnterWorkspace}
              className="button-sm py-2 px-4 rounded-lg bg-[var(--surface-card-inset)] hover:bg-[var(--surface-card-elevated)] border border-[var(--border-card)] text-[var(--text-primary)] cursor-pointer"
            >
              Open workspace
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`bg-[var(--surface-page)] text-[var(--text-primary)] flex overflow-x-hidden ${
        isCopilotViewport ? 'h-[100dvh] overflow-hidden' : 'min-h-screen'
      }`}
    >
      <a
        href="#workspace-main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-50 focus:bg-[var(--surface-nav)] focus:text-[var(--text-on-dark)] focus:py-2 focus:px-3 focus:rounded-lg focus:border focus:border-[var(--accent-gold)] button-sm"
      >
        Skip to workspace content
      </a>

      {mobileSidebarOpen && (
        <div
          onClick={() => setMobileSidebarOpen(false)}
          aria-hidden="true"
          className="fixed inset-0 z-30 bg-black/45 lg:hidden"
        />
      )}

      {/* Forest Green (#123D32) Anchored Navigation Sidebar */}
      <aside
        aria-label="Workspace navigation"
        className={`fixed inset-y-0 left-0 z-40 w-[256px] bg-[var(--surface-nav)] text-[var(--text-on-dark)] border-r border-[var(--border-forest)] flex flex-col justify-between transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] lg:static lg:translate-x-0 shrink-0 ${
          isCopilotViewport ? 'h-full overflow-y-auto' : ''
        } ${mobileSidebarOpen ? 'translate-x-0' : '-translate-x-full'}`}
      >
        <div className="p-5 space-y-6">
          <div className="flex items-center justify-between pb-4 border-b border-[var(--border-forest)]">
            <BrandLogo
              size="md"
              onClick={() => handleSelectWorkspaceSection('documents')}
              ariaLabel="STASIS.ai Documents workspace"
            />
            <button
              type="button"
              onClick={() => setMobileSidebarOpen(false)}
              className="lg:hidden p-2 text-[var(--text-on-dark-muted)] hover:text-[var(--text-on-dark)] bg-[var(--surface-forest)] rounded-lg cursor-pointer"
              aria-label="Close navigation menu"
            >
              <X size={18} />
            </button>
          </div>

          {/* Primary Research Workflow */}
          <div className="space-y-2">
            <div className="px-2 caption-4 font-mono text-[var(--text-on-dark-muted)]/75">
              RESEARCH
            </div>
            <nav aria-label="Primary research workflow" className="space-y-1">
              {primaryNavItems.map((item) => {
                const Icon = item.icon;
                const isActive = activeSection === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-current={isActive ? 'page' : undefined}
                    onClick={() => handleSelectWorkspaceSection(item.id)}
                    className={`w-full flex items-center justify-between py-2.5 px-3 rounded-lg button-xsm transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-gold)] ${
                      isActive
                        ? 'bg-[var(--surface-forest)] text-[var(--text-on-dark)] border border-[var(--accent-gold)]/70'
                        : 'text-[var(--text-on-dark-muted)] hover:bg-[var(--surface-nav-hover)] hover:text-[var(--text-on-dark)] border border-transparent'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <span
                        className={`w-1.5 h-1.5 rounded-full transition-colors ${
                          isActive ? 'bg-[var(--accent-gold)]' : 'bg-transparent'
                        }`}
                      />
                      <Icon
                        size={16}
                        className={
                          isActive
                            ? 'text-[var(--accent-gold)]'
                            : 'text-[var(--text-on-dark-muted)]'
                        }
                      />
                      <span className="whitespace-nowrap">{item.label}</span>
                    </div>
                    {item.badgeCount !== undefined && (
                      <span className="caption-4 font-mono text-[var(--text-on-dark-muted)]">
                        {item.badgeCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
          </div>

          {/* Secondary Tools & System */}
          <div className="pt-4 border-t border-[var(--border-forest)] space-y-2">
            <div className="px-2 caption-4 font-mono text-[var(--text-on-dark-muted)]/75">
              TOOLS &amp; SYSTEM
            </div>
            <nav aria-label="Secondary tools and diagnostics" className="space-y-1">
              {secondaryNavItems.map((item) => {
                const Icon = item.icon;
                const isActive = activeSection === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-current={isActive ? 'page' : undefined}
                    onClick={() => handleSelectWorkspaceSection(item.id)}
                    className={`w-full flex items-center justify-between py-2 px-3 rounded-lg button-xsm transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-gold)] ${
                      isActive
                        ? 'bg-[var(--surface-forest)] text-[var(--text-on-dark)] border border-[var(--accent-gold)]/70'
                        : 'text-[var(--text-on-dark-muted)] hover:bg-[var(--surface-nav-hover)] hover:text-[var(--text-on-dark)] border border-transparent'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <span
                        className={`w-1.5 h-1.5 rounded-full transition-colors ${
                          isActive ? 'bg-[var(--accent-gold)]' : 'bg-transparent'
                        }`}
                      />
                      <Icon
                        size={16}
                        className={
                          isActive
                            ? 'text-[var(--accent-gold)]'
                            : 'text-[var(--text-on-dark-muted)]'
                        }
                      />
                      <span className="whitespace-nowrap">{item.label}</span>
                    </div>
                  </button>
                );
              })}
            </nav>
          </div>
        </div>

        {/* Sidebar Scope Summary */}
        <div className="p-5 border-t border-[var(--border-forest)] bg-[var(--surface-nav)] space-y-3">
          <div className="caption-4 font-mono space-y-1">
            <div className="text-[var(--accent-gold)] font-semibold">
              {activeCollection ? 'ACTIVE COLLECTION' : 'INDEXED CORPUS'}
            </div>
            <div className="truncate text-[var(--text-on-dark)]">
              {activeCollection
                ? `${activeCollection.name} (${activeCollection.domain})`
                : `${uploadedDocumentCount} live PDF${uploadedDocumentCount === 1 ? '' : 's'} · ${collections.length} collection${collections.length === 1 ? '' : 's'}`}
            </div>
          </div>
          {!evaluatorMode && (
            <button
              type="button"
              onClick={handleReturnToLanding}
              className="w-full button-xsm py-2 px-3 rounded-lg bg-[var(--surface-nav-hover)] hover:bg-[var(--surface-forest)] border border-[var(--border-forest)] text-[var(--text-on-dark-muted)] hover:text-[var(--text-on-dark)] flex items-center justify-center gap-2 cursor-pointer"
            >
              <span>Landing page</span>
            </button>
          )}
          {isEvaluator && (
            <button
              type="button"
              onClick={() => void handleEvaluatorLogout()}
              className="w-full button-xsm py-2 px-3 rounded-lg bg-[var(--surface-forest)] hover:bg-[var(--surface-forest-elevated)] border border-[var(--border-forest)] text-[var(--text-on-dark)] flex items-center justify-center gap-2 cursor-pointer"
            >
              <SignOut size={14} />
              <span>Log out (Evaluator)</span>
            </button>
          )}
        </div>
      </aside>

      {/* Main Warm Ivory (#F5F1E8) Workspace */}
      <div
        className={`flex-1 flex flex-col min-w-0 bg-[var(--surface-page)] ${
          isCopilotViewport ? 'min-h-0 h-full overflow-hidden' : ''
        }`}
      >
        {isEvaluator && (
          <div
            role="note"
            className="shrink-0 px-6 py-2 bg-[var(--surface-card-inset)] border-b border-[var(--border-sand)] flex items-center justify-between gap-3 caption-3 text-[var(--text-primary)]"
          >
            <span>Demo corpus — for evaluation only, not legal advice.</span>
            <span className="hidden sm:inline font-mono caption-4 text-[var(--text-metadata)]">
              READ-ONLY EVALUATOR SESSION
            </span>
          </div>
        )}
        {!isCopilotViewport && (
          <header className="sticky top-0 z-30 flex items-center justify-between gap-4 px-6 py-3 bg-[var(--surface-card)]/95 backdrop-blur-md border-b border-[var(--border-card)]">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setMobileSidebarOpen(true)}
                className="lg:hidden p-2 text-[var(--text-on-dark)] bg-[var(--surface-nav)] border border-[var(--border-forest)] rounded-lg cursor-pointer"
                aria-label="Open navigation menu"
              >
                <List size={16} />
              </button>
              <strong className="title-4 text-[var(--text-primary)]">
                {getSectionLabel(activeSection)}
              </strong>
              {activeCollection && (
                <span className="hidden sm:inline-block px-2 py-0.5 rounded-md bg-[var(--surface-card-inset)] border border-[var(--border-sand)] caption-4 font-mono text-[var(--text-metadata)]">
                  {activeCollection.name} · {activeCollection.domain}
                </span>
              )}
            </div>

            <div className="flex items-center gap-3 shrink-0">
              <span className="hidden md:inline-block caption-4 font-mono text-[var(--text-muted)]">
                {uploadedDocumentCount} indexed · {collections.length} collections
              </span>
              {!evaluatorMode && (
                <button
                  type="button"
                  onClick={handleReturnToLanding}
                  className="button-xsm py-2 px-2.5 bg-[var(--surface-card-inset)] hover:bg-[var(--surface-card-elevated)] border border-[var(--border-card)] rounded-lg text-[var(--text-primary)] whitespace-nowrap cursor-pointer"
                >
                  Overview
                </button>
              )}
              {isEvaluator && (
                <button
                  type="button"
                  onClick={() => void handleEvaluatorLogout()}
                  className="button-xsm py-2 px-2.5 bg-[var(--surface-card-inset)] hover:bg-[var(--surface-card-elevated)] border border-[var(--border-card)] rounded-lg text-[var(--text-primary)] flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  <SignOut size={14} />
                  <span>Log out</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => handleSelectWorkspaceSection('research')}
                className="button-xsm py-2 px-3 text-[var(--text-on-dark)] bg-[var(--action-primary)] hover:bg-[var(--surface-forest-elevated)] rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
              >
                Ask Copilot
              </button>
            </div>
          </header>
        )}

        <main
          id="workspace-main-content"
          className={
            isCopilotViewport
              ? 'flex-1 min-h-0 flex flex-col overflow-hidden w-full'
              : 'flex-1 max-w-[1320px] w-full mx-auto px-4 sm:px-6 py-6'
          }
        >
          {backendLoadError && !isCopilotViewport && (
            <div
              role="status"
              className="mb-6 p-3.5 rounded-xl bg-[var(--surface-card)] border border-[var(--border-sand)] flex flex-wrap items-center justify-between gap-3 caption-2 text-[var(--text-primary)]"
            >
              <span>
                <strong className="text-[var(--text-alert)]">
                  Backend connection unavailable:
                </strong>{' '}
                {backendLoadError} Upload and live Copilot queries require FastAPI on port 8000.
              </span>
              <button
                type="button"
                onClick={() => setBackendLoadError(null)}
                className="button-xsm py-1 px-2.5 rounded-md bg-[var(--surface-card-inset)] border border-[var(--border-card)] text-[var(--text-primary)] cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          )}

          <Suspense
            fallback={
              <div
                role="status"
                aria-label="Loading view"
                className="p-5 rounded-xl bg-[var(--surface-card)] border border-[var(--border-card)] caption-2 text-[var(--text-secondary)]"
              >
                Loading...
              </div>
            }
          >
            {activeSection === 'documents' && (
              <DocumentIntelligenceView
                liveDocuments={liveDocuments}
                sampleDocuments={INITIAL_DOCUMENTS}
                showSamples={showSampleCorpus}
                onToggleSamples={() => setShowSampleCorpus((prev) => !prev)}
                collections={collections}
                activeCollectionId={activeCollectionId}
                onAddDocument={handleAddDocument}
                onDeleteDocument={isEvaluator ? undefined : handleDeleteDocument}
                onCreateCollection={handleCreateCollection}
                onToggleCollectionDocument={handleToggleCollectionDocument}
                onDeleteCollection={handleDeleteCollection}
                onOpenCollectionInCopilot={handleOpenCollectionInCopilot}
                onOpenDocumentInCopilot={handleOpenDocumentInCopilot}
                readOnly={isEvaluator}
              />
            )}

            {activeSection === 'research' && (
              <CopilotAndAgentsView
                key="copilot-primary"
                initialMode="copilot"
                hideHeaderModeSwitch
                documents={liveDocuments}
                collections={collections}
                activeCollectionId={activeCollectionId}
                onSelectCollection={setActiveCollectionId}
                onOpenMobileSidebar={() => setMobileSidebarOpen(true)}
              />
            )}

            {activeSection === 'comparison' && (
              <ComparisonViewer
                documents={liveDocuments}
                sampleDocuments={INITIAL_DOCUMENTS}
                findings={liveFindings}
                sampleFindings={INITIAL_FINDINGS}
                selectedFindingId={selectedFindingId}
                onSelectFindingId={setSelectedFindingId}
                onAddFinding={handleAddFinding}
                onAddDocument={handleAddDocument}
                onUpdateFindingStatus={handleUpdateFindingStatus}
                readOnly={isEvaluator}
              />
            )}

            {activeSection === 'tools' && !isEvaluator && (
              <SecondaryToolsView
                documents={liveDocuments}
                collections={collections}
                activeCollectionId={activeCollectionId}
                onSelectCollection={setActiveCollectionId}
                liveClaims={liveClaims}
                sampleClaims={INITIAL_CLAIMS}
                onAddClaim={handleAddClaim}
                obligations={obligations}
                regulatoryChanges={INITIAL_REGULATORY_CHANGES}
                temporalSnapshots={INITIAL_TEMPORAL_SNAPSHOTS}
                onUpdateObligationsWithAudit={handleUpdateObligationsWithAudit}
              />
            )}

            {activeSection === 'system' && <ArchitectureBlueprintView />}
          </Suspense>
        </main>

        {!isCopilotViewport && (
          <footer className="mt-12 border-t border-[var(--border-card)] bg-[var(--surface-footer)] px-6 py-4 caption-2 text-[var(--text-secondary)]">
            <div className="max-w-[1320px] mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="font-mono caption-4 text-[var(--text-primary)]">
                STASIS.ai Research Workspace
              </div>
              <div className="caption-4 text-[var(--text-muted)]">
                Evidence-grounded output; verify citations against indexed source passages.
              </div>
            </div>
          </footer>
        )}
      </div>
    </div>
  );
}
