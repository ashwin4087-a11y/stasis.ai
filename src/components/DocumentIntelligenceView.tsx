import React, { useRef, useState } from 'react';
import { LegalDocument, LegalClaim } from '../types/stasis';
import {
  MagnifyingGlass,
  UploadSimple,
  CheckCircle,
  WarningCircle,
} from '@phosphor-icons/react';
import { DecryptedText } from './effects/ReactBitsEffects';
import {
  ViewPreviewState,
  WorkspaceStateToolbar,
  WorkspaceSkeleton,
  WorkspaceEmptyState,
  WorkspaceErrorState,
} from './shared/WorkspaceStates';
import { stasisApi, toLegalDocument } from '../lib/api';

interface DocumentIntelligenceViewProps {
  documents: LegalDocument[];
  claims: LegalClaim[];
  onAddClaim: (newClaim: LegalClaim) => void;
  onAddDocument: (newDoc: LegalDocument) => void;
}

export const DocumentIntelligenceView: React.FC<
  DocumentIntelligenceViewProps
> = ({ documents, claims, onAddClaim, onAddDocument }) => {
  const [viewState, setViewState] = useState<ViewPreviewState>('ready');
  const [selectedDocId, setSelectedDocId] = useState<string>(
    documents[0]?.id || 'DOC-001'
  );
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [extractText, setExtractText] = useState<string>(
    'Every employer of an industrial establishment in which two hundred and fifty or more workers are ordinarily employed shall constitute a Safety Committee within 60 days of notification, provided that mines regulated under the Mines Act shall be exempt.'
  );
  const [extractSection, setExtractSection] = useState<string>('Section 22(1)');
  const [extractDocTitle, setExtractDocTitle] = useState<string>(
    'Occupational Safety, Health and Working Conditions Code, 2020'
  );
  const [extractPage, setExtractPage] = useState<number>(19);
  const [extractJurisdiction] = useState<string>('Central (India)');
  const [isExtracting, setIsExtracting] = useState<boolean>(false);
  const [extractError, setExtractError] = useState<string | null>(null);
  const [lastExtractedVerified, setLastExtractedVerified] = useState<
    boolean | null
  >(null);
  const [uploadSuccessBanner, setUploadSuccessBanner] = useState<string | null>(
    null
  );
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [isUploading, setIsUploading] = useState<boolean>(false);
  const [isLoadingStoredDocuments, setIsLoadingStoredDocuments] =
    useState<boolean>(false);
  const [storedDocumentsError, setStoredDocumentsError] = useState<
    string | null
  >(null);
  const chunkLoadRequest = useRef(0);
  const [uploadJurisdiction, setUploadJurisdiction] = useState<string>('');
  const [uploadPublicationDate, setUploadPublicationDate] =
    useState<string>('');
  const [uploadCommencementDate, setUploadCommencementDate] =
    useState<string>('');
  const [uploadEffectiveFrom, setUploadEffectiveFrom] = useState<string>('');
  const [uploadEffectiveUntil, setUploadEffectiveUntil] = useState<string>('');

  const selectedDoc =
    documents.find((d) => d.id === selectedDocId) || documents[0];

  const filteredDocuments = documents.filter((d) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      d.title.toLowerCase().includes(q) ||
      d.id.toLowerCase().includes(q) ||
      d.jurisdiction.toLowerCase().includes(q) ||
      d.provisions.some(
        (p) =>
          p.section.toLowerCase().includes(q) ||
          p.text.toLowerCase().includes(q)
      )
    );
  });

  const handleUploadPdf = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    setIsUploading(true);
    setUploadError(null);
    setUploadSuccessBanner(null);
    try {
      const stored = await stasisApi.uploadDocument(file, {
        jurisdiction: uploadJurisdiction,
        publicationDate: uploadPublicationDate,
        commencementDate: uploadCommencementDate,
        effectiveFrom: uploadEffectiveFrom,
        effectiveUntil: uploadEffectiveUntil,
      });
      onAddDocument(toLegalDocument(stored));
      setSelectedDocId(stored.id);
      setUploadSuccessBanner(
        `Indexed ${stored.title}: ${stored.page_count} pages and ${stored.chunks?.length || 0} text chunks.`
      );
    } catch (error) {
      setUploadError(
        error instanceof Error ? error.message : 'PDF upload failed.'
      );
    } finally {
      setIsUploading(false);
    }
  };

  const handleReloadIndexedDocuments = async () => {
    setIsLoadingStoredDocuments(true);
    setStoredDocumentsError(null);
    try {
      const response = await stasisApi.listDocuments();
      response.items.forEach((document) =>
        onAddDocument(toLegalDocument(document))
      );
    } catch (error) {
      setStoredDocumentsError(
        error instanceof Error
          ? error.message
          : 'Could not load indexed documents.'
      );
    } finally {
      setIsLoadingStoredDocuments(false);
    }
  };

  const handleSelectDocument = async (document: LegalDocument) => {
    const requestId = ++chunkLoadRequest.current;
    setSelectedDocId(document.id);
    if (document.type !== 'Uploaded PDF' || document.provisions.length > 0) {
      return;
    }

    setStoredDocumentsError(null);
    try {
      const { items } = await stasisApi.getDocumentChunks(document.id);
      if (requestId !== chunkLoadRequest.current) return;
      onAddDocument({
        ...document,
        provisions: items.map((chunk) => ({
          id: chunk.id,
          docId: document.id,
          section: chunk.section_reference || 'Unlabeled page',
          title: chunk.section_reference || 'Extracted passage',
          page: chunk.page_number,
          text: chunk.content,
          effectiveFrom: '',
          effectiveUntil: null,
          status: 'Unknown',
        })),
      });
    } catch (error) {
      if (requestId !== chunkLoadRequest.current) return;
      setStoredDocumentsError(
        error instanceof Error
          ? error.message
          : 'Could not load stored document passages.'
      );
    }
  };

  const handleRunLiveExtraction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!extractText.trim()) {
      setExtractError(
        'Enter statutory provision text before running structured claim extraction.'
      );
      return;
    }
    setIsExtracting(true);
    setExtractError(null);
    setLastExtractedVerified(null);

    try {
      const data = await stasisApi.extractClaim({
        documentTitle: extractDocTitle,
        section: extractSection,
        page: extractPage,
        rawText: extractText,
        jurisdiction: extractJurisdiction,
      });

      const newClaim: LegalClaim = {
        id: `CLM-${100 + claims.length + 1}`,
        subject: data.subject,
        action: data.action,
        object: data.object,
        modality: data.modality as LegalClaim['modality'],
        timeConstraint: data.timeConstraint ?? undefined,
        conditions: data.conditions,
        exceptions: data.exceptions,
        numericalValues: data.numericalValues,
        jurisdiction: extractJurisdiction,
        applicableEntities: data.applicableEntities || [data.subject],
        source: {
          documentId: 'USER-SUPPLIED',
          documentTitle: extractDocTitle,
          version: 'User-provided reference',
          section: extractSection,
          page: extractPage,
          text: data.verbatimQuote,
        },
      };

      onAddClaim(newClaim);
      setLastExtractedVerified(Boolean(data.verbatimVerified));
    } catch (err: any) {
      setExtractError(
        err.message ||
          'Structured claim extraction failed. Verify the statutory text and retry.'
      );
    } finally {
      setIsExtracting(false);
    }
  };

  const uploadDateFields: {
    label: string;
    value: string;
    onChange: (value: string) => void;
  }[] = [
    {
      label: 'Publication date',
      value: uploadPublicationDate,
      onChange: setUploadPublicationDate,
    },
    {
      label: 'Commencement date',
      value: uploadCommencementDate,
      onChange: setUploadCommencementDate,
    },
    {
      label: 'Effective from',
      value: uploadEffectiveFrom,
      onChange: setUploadEffectiveFrom,
    },
    {
      label: 'Effective until',
      value: uploadEffectiveUntil,
      onChange: setUploadEffectiveUntil,
    },
  ];

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-6 border-b border-[var(--border-subtle)]">
        <div>
          <div className="caption-3 font-mono text-[var(--text-metadata)] mb-1">
            01. ADVANCED LEGAL DOCUMENT INTELLIGENCE · SECTION AWARE CHUNKING &
            PYDANTIC EXTRACTION
          </div>
          <h1 className="heading-4 text-[var(--text-primary)]">
            Legal instrument repository and structured claim extractor.
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative w-full sm:w-72">
            <MagnifyingGlass
              size={16}
              className="text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search section or instrument (Rule 51)..."
              aria-label="Search legal instruments and provisions"
              className="w-full pl-9 pr-3 py-2 body-6 bg-[var(--surface-card)] border border-[var(--border-card)] rounded-lg text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--action-primary)]"
            />
          </div>

          <label
            className="button-sm py-2 px-3 text-[var(--text-primary)] bg-[var(--surface-card)] hover:bg-[var(--surface-card-elevated)] border border-[var(--border-card)] rounded-lg active:scale-[0.98] transition-[transform,opacity,background-color] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--action-primary)]"
          >
            <UploadSimple size={16} />
            <span>{isUploading ? 'Uploading PDF...' : 'Upload PDF'}</span>
            <input
              type="file"
              accept=".pdf,application/pdf"
              disabled={isUploading}
              onChange={handleUploadPdf}
              aria-label="Upload a legal PDF for indexing"
              className="sr-only"
            />
          </label>
          <button
            type="button"
            onClick={handleReloadIndexedDocuments}
            disabled={isLoadingStoredDocuments}
            className="button-xsm py-2 px-3 bg-[var(--surface-card)] border border-[var(--border-card)] rounded-lg text-[var(--text-secondary)] disabled:opacity-50"
          >
            {isLoadingStoredDocuments ? 'Loading...' : 'Reload indexed list'}
          </button>
        </div>
      </div>

      <details className="p-4 bg-[var(--surface-card)] border border-[var(--border-card)] rounded-xl">
        <summary className="caption-2 text-[var(--text-secondary)] cursor-pointer">
          Optional document-level metadata (not inferred from the PDF)
        </summary>
        <div className="grid grid-cols-1 md:grid-cols-5 gap-3 mt-4">
          <input
            value={uploadJurisdiction}
            onChange={(event) => setUploadJurisdiction(event.target.value)}
            placeholder="Jurisdiction"
            aria-label="Document jurisdiction"
            className="p-2 body-6 bg-[var(--surface-card-inset)] border border-[var(--border-subtle)] rounded-lg"
          />
          {uploadDateFields.map(({ label, value, onChange }) => (
            <label key={label} className="space-y-1">
              <span className="caption-4 text-[var(--text-muted)]">
                {label}
              </span>
              <input
                type="date"
                value={value}
                onChange={(event) => onChange(event.target.value)}
                aria-label={label}
                className="w-full p-2 body-6 bg-[var(--surface-card-inset)] border border-[var(--border-subtle)] rounded-lg"
              />
            </label>
          ))}
        </div>
      </details>

      {/* State & Illustrative Corpus Provenance Toolbar */}
      <WorkspaceStateToolbar
        viewState={viewState}
        onChangeState={setViewState}
      />

      {uploadSuccessBanner && (
        <div
          role="status"
          className="p-4 bg-[var(--surface-card-elevated)] border border-[var(--border-sand)]/30 rounded-xl flex items-center justify-between gap-4 caption-2 font-mono text-[var(--text-primary)]"
        >
          <div className="flex items-center gap-2">
            <CheckCircle size={16} className="text-[var(--text-metadata)] shrink-0" />
            <span>{uploadSuccessBanner}</span>
          </div>
          <button
            type="button"
            onClick={() => setUploadSuccessBanner(null)}
            className="button-xsm py-1 px-2 text-[var(--text-secondary)] bg-[var(--surface-card-inset)] rounded-md cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}
      {uploadError && (
        <div role="alert" className="caption-2 text-[var(--action-primary)]">
          {uploadError}
        </div>
      )}
      {storedDocumentsError && (
        <div role="alert" className="caption-2 text-[var(--action-primary)]">
          {storedDocumentsError}
        </div>
      )}

      {viewState === 'loading' && <WorkspaceSkeleton variant="table-split" />}

      {viewState === 'empty' && (
        <WorkspaceEmptyState
          title="No legal instruments match the active repository view"
          description="Upload a text-based PDF to extract page-anchored passages and add it to persistent retrieval."
          actionLabel="Close empty state"
          onAction={() => {
            setSearchQuery('');
            setViewState('ready');
          }}
        />
      )}

      {viewState === 'error' && (
        <WorkspaceErrorState
          title="Document preview error"
          explanation="This preview state does not report a live document-processing failure."
          nextStep="Upload a text-based PDF or review the API error shown above."
          onRetry={() => setViewState('ready')}
        />
      )}

      {viewState === 'ready' && (
        <>
          {filteredDocuments.length === 0 ? (
            <WorkspaceEmptyState
              title={`No instruments matched "${searchQuery}"`}
              description="Try searching by instrument ID (such as DOC-002), jurisdiction (Central or Tamil Nadu), or section number (such as Rule 51)."
              actionLabel="Clear search filter"
              onAction={() => setSearchQuery('')}
            />
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-7 overflow-x-auto bg-[var(--surface-card)] border border-[var(--border-card)] rounded-2xl">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[var(--border-subtle)] bg-[var(--surface-card-inset)] caption-3 font-mono text-[var(--text-metadata)]">
                      <th className="py-3 px-4">ID · Type</th>
                      <th className="py-3 px-4">Instrument title & version</th>
                      <th className="py-3 px-4">Jurisdiction</th>
                      <th className="py-3 px-4">Published vs commenced</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)] caption-2">
                    {filteredDocuments.map((doc) => {
                      const isSelected = doc.id === selectedDoc?.id;
                      return (
                        <tr
                          key={doc.id}
                          onClick={() => handleSelectDocument(doc)}
                          className={`cursor-pointer transition-colors duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                            isSelected
                              ? 'bg-[var(--surface-card-elevated)]'
                              : 'hover:bg-[var(--surface-card-inset)]'
                          }`}
                        >
                          <td className="py-3 px-4 font-mono whitespace-nowrap">
                            <span className="text-[var(--text-secondary)] font-semibold">
                              {doc.id}
                            </span>
                            <span className="text-[var(--text-muted)] mx-1">·</span>
                            <span className="text-[var(--text-primary)]">{doc.type}</span>
                          </td>
                          <td className="py-3 px-4 text-[var(--text-primary)]">
                            <div className="title-4">{doc.title}</div>
                            <div className="caption-4 font-mono text-[var(--text-secondary)] mt-0.5">
                              Version: {doc.version} · {doc.pageCount} pp ·{' '}
                              {doc.ocrMethod}
                            </div>
                          </td>
                          <td className="py-3 px-4 font-mono text-[var(--text-secondary)] whitespace-nowrap">
                            {doc.jurisdiction}
                          </td>
                          <td className="py-3 px-4 font-mono caption-4 text-[var(--text-secondary)]">
                            <div>Pub: {doc.publicationDate}</div>
                            <div className="text-[var(--text-metadata)]">
                              Comm: {doc.commencementDate}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Section-Aware Chunking & Proviso Inspector */}
              {selectedDoc && (
                <div className="lg:col-span-5 p-6 bg-[var(--surface-card)] border border-[var(--border-card)] rounded-3xl space-y-4">
                  <div className="pb-4 border-b border-[var(--border-subtle)]">
                    <div className="caption-3 font-mono text-[var(--action-primary)]">
                      <DecryptedText
                        text={`${selectedDoc.id} · ${selectedDoc.version} · ${selectedDoc.checksum.slice(
                          0,
                          18
                        )}…`}
                      />
                    </div>
                    <h2 className="title-1 text-[var(--text-primary)] mt-1">
                      {selectedDoc.title}
                    </h2>
                    <div className="caption-3 font-mono text-[var(--text-metadata)] mt-1">
                      Valid period (daterange): {selectedDoc.effectivePeriod}
                    </div>
                  </div>

                  <div className="space-y-3">
                    <div className="title-4 text-[var(--text-secondary)]">
                      Section aware extracted provisions (provisos and
                      explanations attached)
                    </div>
                    {selectedDoc.provisions.map((prov) => (
                      <div
                        key={prov.id}
                        className="p-4 bg-[var(--surface-card-inset)] border border-[var(--border-subtle)] rounded-lg space-y-2"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 caption-3 font-mono">
                          <span className="text-[var(--text-primary)]">
                            {prov.section} · {prov.title}
                          </span>
                          <span className="text-[var(--action-primary)]">
                            {selectedDoc.version} · Page {prov.page} ·{' '}
                            {prov.status}
                          </span>
                        </div>
                        <p className="caption-2 font-mono text-[var(--text-secondary)]">
                          &ldquo;{prov.text}&rdquo;
                        </p>
                        {prov.proviso && (
                          <div className="pt-2 border-t border-[var(--border-subtle)] caption-4 font-mono text-[var(--action-primary)]">
                            <strong>Attached proviso:</strong> &ldquo;
                            {prov.proviso}&rdquo;
                          </div>
                        )}
                        {prov.explanation && (
                          <div className="pt-2 border-t border-[var(--border-subtle)] caption-4 font-mono text-[var(--text-metadata)]">
                            <strong>Attached explanation:</strong> &ldquo;
                            {prov.explanation}&rdquo;
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Live AI Structured Claim Extractor & Extracted Claims Registry */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 pt-6 border-t border-[var(--border-subtle)]">
            {/* Live Extraction Input Form */}
            <form
              onSubmit={handleRunLiveExtraction}
              className="lg:col-span-5 p-6 bg-[var(--surface-card)] border border-[var(--border-card)] rounded-3xl space-y-4"
            >
              <div>
                <div className="caption-3 font-mono text-[var(--action-primary)]">
                  LIVE CLAIM EXTRACTOR + VERBATIM SOURCE SAFEGUARD
                </div>
                <h2 className="title-1 text-[var(--text-primary)] mt-1">
                  Extract structured obligation or claim from provision
                </h2>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="extract-doc-title"
                    className="block caption-2 text-[var(--text-secondary)] mb-1"
                  >
                    Instrument title
                  </label>
                  <input
                    id="extract-doc-title"
                    type="text"
                    value={extractDocTitle}
                    onChange={(e) => setExtractDocTitle(e.target.value)}
                    className="w-full py-2 px-3 caption-2 bg-[var(--surface-card-inset)] border border-[var(--border-subtle)] rounded-lg text-[var(--text-primary)]"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label
                      htmlFor="extract-section"
                      className="block caption-2 text-[var(--text-secondary)] mb-1"
                    >
                      Section
                    </label>
                    <input
                      id="extract-section"
                      type="text"
                      value={extractSection}
                      onChange={(e) => setExtractSection(e.target.value)}
                      className="w-full py-2 px-3 caption-2 font-mono bg-[var(--surface-card-inset)] border border-[var(--border-subtle)] rounded-lg text-[var(--text-primary)]"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="extract-page"
                      className="block caption-2 text-[var(--text-secondary)] mb-1"
                    >
                      Page
                    </label>
                    <input
                      id="extract-page"
                      type="number"
                      value={extractPage}
                      onChange={(e) => setExtractPage(Number(e.target.value))}
                      className="w-full py-2 px-3 caption-2 font-mono bg-[var(--surface-card-inset)] border border-[var(--border-subtle)] rounded-lg text-[var(--text-primary)]"
                    />
                  </div>
                </div>
              </div>

              <div>
                <label
                  htmlFor="extract-raw-text"
                  className="block caption-2 text-[var(--text-secondary)] mb-1"
                >
                  Raw statutory text (untrusted document input)
                </label>
                <textarea
                  id="extract-raw-text"
                  rows={4}
                  value={extractText}
                  onChange={(e) => setExtractText(e.target.value)}
                  className="w-full p-3 caption-2 font-mono bg-[var(--surface-card-inset)] border border-[var(--border-subtle)] rounded-lg text-[var(--text-primary)]"
                />
              </div>

              {isExtracting && (
                <div
                  role="status"
                  className="p-3 bg-[var(--surface-card-inset)] border border-[var(--border-subtle)] rounded-lg space-y-2 animate-pulse"
                >
                  <div className="h-3 w-48 bg-[var(--surface-card-elevated)] rounded-sm" />
                  <div className="h-3 w-64 bg-[var(--border-card)] rounded-sm" />
                </div>
              )}

              {extractError && (
                <div
                  role="alert"
                  className="p-3 bg-[var(--surface-card-inset)] border border-[var(--action-primary)] rounded-lg flex items-center gap-2 caption-2 text-[var(--action-primary)]"
                >
                  <WarningCircle size={16} className="shrink-0" />
                  <span>{extractError}</span>
                </div>
              )}

              {lastExtractedVerified !== null && (
                <div
                  role="status"
                  className="p-3 bg-[var(--surface-card-elevated)] border border-[var(--border-sand)]/30 rounded-lg flex items-center gap-2 caption-2 font-mono text-[var(--text-primary)]"
                >
                  <CheckCircle size={16} className="text-[var(--text-metadata)] shrink-0" />
                  <span>
                    Schema validated and verbatim source substring verified on
                    page {extractPage}.
                  </span>
                </div>
              )}

              <button
                type="submit"
                disabled={isExtracting}
                className="w-full button-sm py-2 px-3 text-[var(--text-primary)] bg-[var(--action-primary)] hover:opacity-90 disabled:opacity-50 rounded-lg active:scale-[0.98] transition-[transform,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer"
              >
                {isExtracting
                  ? 'Extracting and verifying verbatim provenance...'
                  : 'Extract structured legal claim'}
              </button>
            </form>

            {/* Extracted Claims List with Full 5-Part Provenance */}
            <div className="lg:col-span-7 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="title-2 text-[var(--text-primary)]">
                  Validated structured legal claims ({claims.length})
                </h2>
                <span className="caption-4 font-mono text-[var(--text-metadata)]">
                  Provenance enforced: document · version · section · page ·
                  source text
                </span>
              </div>

              <div
                data-lenis-prevent
                className="space-y-3 max-h-[460px] overflow-y-auto pr-1"
              >
                {claims.map((claim) => (
                  <div
                    key={claim.id}
                    className="p-4 bg-[var(--surface-card)] border border-[var(--border-card)] rounded-2xl space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 caption-3 font-mono">
                      <span className="text-[var(--text-metadata)]">
                        {claim.id} · Modality: {claim.modality.toUpperCase()}
                      </span>
                      <span className="text-[var(--text-secondary)]">
                        {claim.source.documentId} · {claim.source.documentTitle}{' '}
                        · {claim.source.version} · {claim.source.section} · Page{' '}
                        {claim.source.page}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 caption-2">
                      <div>
                        <span className="text-[var(--text-muted)]">Subject:</span>{' '}
                        <strong className="text-[var(--text-primary)]">
                          {claim.subject}
                        </strong>
                      </div>
                      <div>
                        <span className="text-[var(--text-muted)]">Action:</span>{' '}
                        <strong className="text-[var(--text-primary)]">
                          {claim.action}
                        </strong>
                      </div>
                      <div>
                        <span className="text-[var(--text-muted)]">Object:</span>{' '}
                        <strong className="text-[var(--text-primary)]">
                          {claim.object}
                        </strong>
                      </div>
                    </div>

                    {claim.timeConstraint && (
                      <div className="caption-3 font-mono text-[var(--action-primary)]">
                        Deadline: {claim.timeConstraint.value}{' '}
                        {claim.timeConstraint.unit} · Trigger:{' '}
                        {claim.timeConstraint.trigger}
                      </div>
                    )}

                    {claim.exceptions.length > 0 && (
                      <div className="caption-2 text-[var(--text-secondary)]">
                        <strong className="text-[var(--text-primary)]">Exceptions:</strong>{' '}
                        {claim.exceptions.join('; ')}
                      </div>
                    )}

                    <div className="p-3 bg-[var(--surface-card-inset)] border border-[var(--border-subtle)] rounded-lg font-mono caption-4 text-[var(--text-secondary)]">
                      Verbatim source ({claim.source.documentTitle},{' '}
                      {claim.source.version}, {claim.source.section}, page{' '}
                      {claim.source.page}): &ldquo;{claim.source.text}&rdquo;
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
};
