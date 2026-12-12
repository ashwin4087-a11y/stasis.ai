import React, { useEffect, useRef, useState } from 'react';
import {
  LegalDocument,
  ResearchCollection,
  ResearchDomain,
} from '../types/stasis';
import {
  MagnifyingGlass,
  UploadSimple,
  CheckCircle,
  FolderPlus,
  ArrowRight,
  Trash,
  ChatCircleText,
} from '@phosphor-icons/react';
import { WorkspaceEmptyState } from './shared/WorkspaceStates';
import { stasisApi, toLegalDocument } from '../lib/api';

interface DocumentIntelligenceViewProps {
  liveDocuments: LegalDocument[];
  sampleDocuments: LegalDocument[];
  showSamples: boolean;
  onToggleSamples: () => void;
  collections: ResearchCollection[];
  activeCollectionId: string | null;
  onAddDocument: (newDoc: LegalDocument) => void;
  onDeleteDocument?: (documentId: string) => Promise<void>;
  onCreateCollection: (input: {
    name: string;
    domain: ResearchDomain;
    documentIds: string[];
  }) => ResearchCollection;
  onToggleCollectionDocument: (
    collectionId: string,
    documentId: string
  ) => void;
  onDeleteCollection: (collectionId: string) => void;
  onOpenCollectionInCopilot: (collectionId: string) => void;
  onOpenDocumentInCopilot: (doc: LegalDocument) => void;
  readOnly?: boolean;
}

export const DocumentIntelligenceView: React.FC<
  DocumentIntelligenceViewProps
> = ({
  liveDocuments,
  sampleDocuments,
  showSamples,
  onToggleSamples,
  collections,
  activeCollectionId,
  onAddDocument,
  onDeleteDocument,
  onCreateCollection,
  onToggleCollectionDocument,
  onDeleteCollection,
  onOpenCollectionInCopilot,
  onOpenDocumentInCopilot,
  readOnly = false,
}) => {
  const visibleDocuments = showSamples
    ? [...liveDocuments, ...sampleDocuments]
    : liveDocuments;

  const [selectedDocId, setSelectedDocId] = useState<string>(
    visibleDocuments[0]?.id || ''
  );
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [domainFilter, setDomainFilter] = useState<'all' | ResearchDomain>('all');
  const [uploadSuccessBanner, setUploadSuccessBanner] = useState<string | null>(
    null
  );
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [isUploading, setIsUploading] = useState<boolean>(false);
  const [isLoadingStoredDocuments, setIsLoadingStoredDocuments] =
    useState<boolean>(false);
  const [isLoadingSelectedChunks, setIsLoadingSelectedChunks] =
    useState<boolean>(false);
  const [deletingDocId, setDeletingDocId] = useState<string | null>(null);
  const [storedDocumentsError, setStoredDocumentsError] = useState<
    string | null
  >(null);
  const chunkLoadRequest = useRef(0);
  const [uploadDomain, setUploadDomain] = useState<ResearchDomain>('academic');
  const [uploadJurisdiction, setUploadJurisdiction] = useState<string>('');
  const [uploadPublicationDate, setUploadPublicationDate] =
    useState<string>('');
  const [uploadCommencementDate, setUploadCommencementDate] =
    useState<string>('');
  const [uploadEffectiveFrom, setUploadEffectiveFrom] = useState<string>('');
  const [uploadEffectiveUntil, setUploadEffectiveUntil] = useState<string>('');
  const [collectionName, setCollectionName] = useState<string>('');
  const [collectionDomain, setCollectionDomain] =
    useState<ResearchDomain>('academic');
  const [collectionSelectedDocIds, setCollectionSelectedDocIds] = useState<
    string[]
  >([]);
  const [collectionError, setCollectionError] = useState<string | null>(null);

  const selectedDoc =
    visibleDocuments.find((d) => d.id === selectedDocId) || visibleDocuments[0];

  useEffect(() => {
    if (visibleDocuments.length > 0 && !visibleDocuments.some((d) => d.id === selectedDocId)) {
      setSelectedDocId(visibleDocuments[0].id);
    }
  }, [visibleDocuments, selectedDocId]);

  const filteredDocuments = visibleDocuments.filter((d) => {
    const docDomain: ResearchDomain = d.domain || 'legal';
    if (domainFilter !== 'all' && docDomain !== domainFilter) return false;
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
        domain: uploadDomain,
        jurisdiction: uploadJurisdiction,
        publicationDate: uploadPublicationDate,
        commencementDate: uploadCommencementDate,
        effectiveFrom: uploadEffectiveFrom,
        effectiveUntil: uploadEffectiveUntil,
      });
      onAddDocument(toLegalDocument(stored));
      setSelectedDocId(stored.id);
      setCollectionSelectedDocIds((prev) =>
        prev.includes(stored.id) ? prev : [...prev, stored.id]
      );
      setUploadSuccessBanner(
        `Indexed ${stored.title} (${uploadDomain}): ${stored.page_count} pages and ${stored.chunks?.length || 0} passages.`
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
    setIsLoadingSelectedChunks(true);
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
    } finally {
      if (requestId === chunkLoadRequest.current) {
        setIsLoadingSelectedChunks(false);
      }
    }
  };

  const handleDeleteUploadedDocument = async (document: LegalDocument) => {
    if (!onDeleteDocument || document.type !== 'Uploaded PDF') return;
    setDeletingDocId(document.id);
    setStoredDocumentsError(null);
    setUploadSuccessBanner(null);
    try {
      await onDeleteDocument(document.id);
      setCollectionSelectedDocIds((prev) =>
        prev.filter((id) => id !== document.id)
      );
      if (selectedDocId === document.id) {
        const remaining = visibleDocuments.find((d) => d.id !== document.id);
        setSelectedDocId(remaining?.id || '');
      }
    } catch (error) {
      setStoredDocumentsError(
        error instanceof Error
          ? error.message
          : 'Could not delete uploaded PDF.'
      );
    } finally {
      setDeletingDocId(null);
    }
  };

  const handleToggleDraftDocument = (docId: string) => {
    setCollectionSelectedDocIds((prev) =>
      prev.includes(docId) ? prev.filter((id) => id !== docId) : [...prev, docId]
    );
  };

  const handleSubmitCreateCollection = (event: React.FormEvent) => {
    event.preventDefault();
    const trimmed = collectionName.trim();
    if (!trimmed) {
      setCollectionError('Enter a collection name before creating.');
      return;
    }
    setCollectionError(null);
    onCreateCollection({
      name: trimmed,
      domain: collectionDomain,
      documentIds: collectionSelectedDocIds,
    });
    setCollectionName('');
    setCollectionSelectedDocIds([]);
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
    <div className="space-y-6">
      {/* Header & Toolbar */}
      <div className="space-y-4 pb-4 border-b border-[var(--border-subtle)]">
        <div>
          <h1 className="heading-4 text-[var(--text-primary)]">
            Documents &amp; Collections
          </h1>
          <p className="body-6 text-[var(--text-secondary)] mt-0.5">
            {readOnly
              ? 'Browse indexed demo documents, inspect extracted passages, and group research collections.'
              : 'Upload PDFs to the vector index, inspect extracted passages, and group research collections.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto">
            <div className="relative w-full sm:w-64">
              <MagnifyingGlass
                size={15}
                className="text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2"
              />
              <input
                id="doc-search-input"
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search documents..."
                aria-label="Search uploaded documents and passages"
                className="w-full pl-9 pr-3 py-1.5 body-6 bg-[var(--surface-card-inset)] border border-[var(--border-card)] rounded-lg text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-gold)]"
              />
            </div>

            <select
              id="doc-domain-filter"
              value={domainFilter}
              onChange={(event) =>
                setDomainFilter(event.target.value as 'all' | ResearchDomain)
              }
              aria-label="Filter documents by domain"
              className="py-1.5 px-2.5 caption-3 bg-[var(--surface-card-inset)] border border-[var(--border-card)] rounded-lg text-[var(--text-primary)] cursor-pointer"
            >
              <option value="all">All domains</option>
              <option value="academic">Academic</option>
              <option value="legal">Legal</option>
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!readOnly && (
              <>
                <label className="flex items-center gap-1.5 caption-3 text-[var(--text-secondary)] bg-[var(--surface-card-inset)] border border-[var(--border-card)] rounded-lg px-2.5 py-1.5">
                  <span>Domain:</span>
                  <select
                    id="doc-upload-domain"
                    value={uploadDomain}
                    onChange={(event) =>
                      setUploadDomain(event.target.value as ResearchDomain)
                    }
                    aria-label="Upload document domain"
                    className="bg-transparent text-[var(--text-primary)] font-medium focus:outline-none cursor-pointer"
                  >
                    <option value="academic">Academic</option>
                    <option value="legal">Legal</option>
                  </select>
                </label>

                <label className="button-xsm py-2 px-3.5 text-[var(--text-on-dark)] bg-[var(--action-primary)] hover:bg-[var(--surface-forest-elevated)] rounded-lg flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0">
                  <UploadSimple size={15} />
                  <span>{isUploading ? 'Uploading...' : 'Upload PDF'}</span>
                  <input
                    type="file"
                    accept=".pdf,application/pdf"
                    disabled={isUploading}
                    onChange={handleUploadPdf}
                    aria-label="Upload a PDF for indexing"
                    className="sr-only"
                  />
                </label>
              </>
            )}

            <button
              type="button"
              onClick={handleReloadIndexedDocuments}
              disabled={isLoadingStoredDocuments}
              className="button-xsm py-2 px-3 bg-[var(--surface-card)] hover:bg-[var(--surface-card-elevated)] border border-[var(--border-card)] rounded-lg text-[var(--text-primary)] disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              {isLoadingStoredDocuments ? 'Loading...' : 'Reload'}
            </button>

            <button
              type="button"
              onClick={onToggleSamples}
              className={`button-xsm py-2 px-3 rounded-lg border cursor-pointer transition-colors whitespace-nowrap ${
                showSamples
                  ? 'bg-[var(--surface-card-elevated)] border-[var(--border-sand)] text-[var(--text-primary)]'
                  : 'bg-[var(--surface-card-inset)] border-[var(--border-card)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {showSamples
                ? 'Hide samples'
                : `Sample corpus (${sampleDocuments.length})`}
            </button>
          </div>
        </div>
      </div>

      {/* Optional Legal Dates (relevant when uploading legal instruments) */}
      {!readOnly && (
      <details className="px-4 py-3 bg-[var(--surface-card)] border border-[var(--border-card)] rounded-xl">
        <summary className="caption-3 text-[var(--text-primary)] cursor-pointer">
          Optional document dates &amp; jurisdiction (for Legal PDFs)
        </summary>
        <div className="grid grid-cols-1 md:grid-cols-5 gap-3 mt-4 items-end">
          <label className="space-y-1">
            <span className="block caption-4 text-[var(--text-muted)]">
              Jurisdiction
            </span>
            <input
              id="upload-jurisdiction"
              value={uploadJurisdiction}
              onChange={(event) => setUploadJurisdiction(event.target.value)}
              placeholder="e.g. Central"
              aria-label="Document jurisdiction"
              className="w-full p-2 body-6 bg-[var(--surface-card-inset)] border border-[var(--border-card)] rounded-lg text-[var(--text-primary)]"
            />
          </label>
          {uploadDateFields.map(({ label, value, onChange }) => (
            <label key={label} className="space-y-1">
              <span className="block caption-4 text-[var(--text-muted)]">
                {label}
              </span>
              <input
                id={`upload-${label.toLowerCase().replace(/\s+/g, '-')}`}
                type="date"
                value={value}
                onChange={(event) => onChange(event.target.value)}
                aria-label={label}
                className="w-full p-2 body-6 bg-[var(--surface-card-inset)] border border-[var(--border-card)] rounded-lg text-[var(--text-primary)]"
              />
            </label>
          ))}
        </div>
      </details>
      )}

      {showSamples && (
        <div
          role="status"
          className="px-4 py-2.5 rounded-xl bg-[var(--surface-card)] border border-[var(--border-sand)] flex flex-wrap items-center justify-between gap-2 caption-3 text-[var(--text-secondary)]"
        >
          <span>
            <strong className="font-mono text-[var(--text-metadata)]">
              SAMPLE DATA VISIBLE:
            </strong>{' '}
            {sampleDocuments.length} illustrative statutory samples are shown alongside {liveDocuments.length} live PDF{liveDocuments.length === 1 ? '' : 's'}. Sample entries are not sent to live vector search.
          </span>
          <button
            type="button"
            onClick={onToggleSamples}
            className="button-xsm py-1 px-2.5 rounded-md bg-[var(--surface-card-inset)] border border-[var(--border-card)] text-[var(--text-primary)] cursor-pointer"
          >
            Show live only
          </button>
        </div>
      )}

      {uploadSuccessBanner && (
        <div
          role="status"
          className="p-4 bg-[var(--surface-card)] border border-[var(--border-sand)] rounded-xl flex items-center justify-between gap-4 caption-2 font-mono text-[var(--text-primary)]"
        >
          <div className="flex items-center gap-2">
            <CheckCircle size={16} className="text-[var(--text-metadata)] shrink-0" />
            <span>{uploadSuccessBanner}</span>
          </div>
          <button
            type="button"
            onClick={() => setUploadSuccessBanner(null)}
            className="button-xsm py-1 px-2 text-[var(--text-secondary)] bg-[var(--surface-card-inset)] border border-[var(--border-card)] rounded-md cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}
      {uploadError && (
        <div role="alert" className="caption-2 text-[var(--text-alert)]">
          {uploadError}
        </div>
      )}
      {storedDocumentsError && (
        <div role="alert" className="caption-2 text-[var(--text-alert)]">
          {storedDocumentsError}
        </div>
      )}

      {visibleDocuments.length === 0 ? (
        <div className="p-8 bg-[var(--surface-card)] border border-[var(--border-card)] rounded-2xl max-w-[680px] mx-auto text-center space-y-5">
          <div className="space-y-2">
            <h2 className="title-1 text-[var(--text-primary)]">
              No PDFs indexed yet
            </h2>
            <p className="body-6 text-[var(--text-secondary)] max-w-[500px] mx-auto">
              Upload a legal statute or academic paper PDF above to extract sections, build embeddings, and query grounded answers with Copilot.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3">
            {!readOnly && (
              <label className="button-sm py-2 px-4 text-[var(--text-on-dark)] bg-[var(--action-primary)] hover:bg-[var(--surface-forest-elevated)] rounded-lg inline-flex items-center gap-2 cursor-pointer">
                <UploadSimple size={16} weight="bold" />
                <span>Upload your first PDF</span>
                <input
                  type="file"
                  accept=".pdf,application/pdf"
                  disabled={isUploading}
                  onChange={handleUploadPdf}
                  aria-label="Upload your first PDF"
                  className="sr-only"
                />
              </label>
            )}
            <button
              type="button"
              onClick={onToggleSamples}
              className="button-sm py-2 px-4 bg-[var(--surface-card-inset)] border border-[var(--border-card)] text-[var(--text-primary)] rounded-lg cursor-pointer hover:bg-[var(--surface-card-elevated)]"
            >
              Preview illustrative sample corpus
            </button>
          </div>
        </div>
      ) : filteredDocuments.length === 0 ? (
        <WorkspaceEmptyState
          title="No matching documents"
          description="Try another search term or reset the domain filter."
          actionLabel="Reset filters"
          onAction={() => {
            setSearchQuery('');
            setDomainFilter('all');
          }}
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-7 bg-[var(--surface-card)] border border-[var(--border-card)] rounded-xl overflow-hidden">
            {/* Mobile Card List */}
            <div className="md:hidden divide-y divide-[var(--border-subtle)]">
              {filteredDocuments.map((doc) => {
                const isSelected = doc.id === selectedDoc?.id;
                const isLive = doc.type === 'Uploaded PDF';
                return (
                  <button
                    key={doc.id}
                    type="button"
                    onClick={() => handleSelectDocument(doc)}
                    className={`w-full text-left p-4 space-y-1.5 transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-[var(--surface-card-elevated)]'
                        : 'hover:bg-[var(--surface-card-inset)]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 caption-4 font-mono">
                      <span
                        className={`px-2 py-0.5 rounded border ${
                          isLive
                            ? 'bg-[var(--action-primary)] text-[var(--text-on-dark)] border-[var(--action-primary)]'
                            : 'bg-[var(--surface-card-inset)] text-[var(--text-secondary)] border-[var(--border-sand)]'
                        }`}
                      >
                        {isLive
                          ? `LIVE · ${(doc.domain || 'legal').toUpperCase()}`
                          : `SAMPLE DATA · ${doc.type}`}
                      </span>
                      <span className="text-[var(--text-muted)]">
                        {doc.pageCount} pp
                      </span>
                    </div>
                    <div className="title-4 text-[var(--text-primary)]">
                      {doc.title}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[var(--border-card)] bg-[var(--surface-card-elevated)] caption-4 font-mono text-[var(--text-metadata)]">
                    <th className="py-3 px-4 whitespace-nowrap">Origin &amp; Domain</th>
                    <th className="py-3 px-4">Document title</th>
                    <th className="py-3 px-4 whitespace-nowrap">Pages</th>
                    <th className="py-3 px-4 whitespace-nowrap">Dates / Scope</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)] caption-2">
                  {filteredDocuments.map((doc) => {
                    const isSelected = doc.id === selectedDoc?.id;
                    const isLive = doc.type === 'Uploaded PDF';
                    return (
                      <tr
                        key={doc.id}
                        onClick={() => handleSelectDocument(doc)}
                        className={`cursor-pointer transition-colors ${
                          isSelected
                            ? 'bg-[var(--surface-card-inset)]'
                            : 'hover:bg-[var(--surface-card-elevated)]/60'
                        }`}
                      >
                        <td className="py-3 px-4 font-mono whitespace-nowrap align-top">
                          <span
                            className={`inline-block px-2 py-0.5 rounded border caption-4 ${
                              isLive
                                ? 'bg-[var(--action-primary)] text-[var(--text-on-dark)] border-[var(--action-primary)]'
                                : 'bg-[var(--surface-card-inset)] text-[var(--text-secondary)] border-[var(--border-sand)]'
                            }`}
                          >
                            {isLive
                              ? `LIVE · ${(doc.domain || 'legal').toUpperCase()}`
                              : 'SAMPLE DATA'}
                          </span>
                          <div className="caption-4 text-[var(--text-muted)] mt-1">
                            {doc.id.slice(0, 8)}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-[var(--text-primary)] align-top">
                          <div className="title-4">{doc.title}</div>
                          <div className="caption-4 font-mono text-[var(--text-muted)] mt-0.5">
                            {isLive ? doc.version || 'Indexed PDF' : doc.version}
                          </div>
                        </td>
                        <td className="py-3 px-4 font-mono caption-4 text-[var(--text-secondary)] whitespace-nowrap align-top">
                          {doc.pageCount} pp
                        </td>
                        <td className="py-3 px-4 font-mono caption-4 text-[var(--text-secondary)] whitespace-nowrap align-top">
                          {doc.jurisdiction &&
                            doc.jurisdiction !== 'Not provided' &&
                            doc.jurisdiction !== 'Unknown' && (
                              <div>{doc.jurisdiction}</div>
                            )}
                          {(doc.publicationDate || doc.commencementDate) && (
                            <div className="text-[var(--text-muted)]">
                              {doc.publicationDate || doc.commencementDate}
                            </div>
                          )}
                          {(!doc.jurisdiction ||
                            doc.jurisdiction === 'Not provided' ||
                            doc.jurisdiction === 'Unknown') &&
                            !doc.publicationDate &&
                            !doc.commencementDate && (
                              <span className="text-[var(--text-muted)]">—</span>
                            )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Passage Inspector */}
          {selectedDoc && (
            <div className="lg:col-span-5 p-5 bg-[var(--surface-card)] border border-[var(--border-card)] rounded-xl space-y-4">
              <div className="pb-3 border-b border-[var(--border-subtle)] space-y-2">
                <div className="caption-4 font-mono text-[var(--text-metadata)] flex flex-wrap items-center gap-1.5">
                  <span>{selectedDoc.id.slice(0, 8)}</span>
                  <span>·</span>
                  <span>
                    {selectedDoc.type === 'Uploaded PDF'
                      ? selectedDoc.version || 'Indexed PDF'
                      : 'Illustrative sample'}
                  </span>
                  <span>·</span>
                  <span className="capitalize">{selectedDoc.domain || 'legal'}</span>
                </div>
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <h2 className="title-2 text-[var(--text-primary)] break-words min-w-0">
                    {selectedDoc.title}
                  </h2>
                  <div className="flex items-center gap-2 shrink-0">
                    {selectedDoc.type === 'Uploaded PDF' && (
                      <button
                        type="button"
                        onClick={() => onOpenDocumentInCopilot(selectedDoc)}
                        className="button-xsm py-1.5 px-2.5 bg-[var(--action-primary)] text-[var(--text-on-dark)] hover:bg-[var(--surface-forest-elevated)] rounded-lg flex items-center gap-1 cursor-pointer"
                      >
                        <ChatCircleText size={14} />
                        <span>Ask</span>
                      </button>
                    )}
                    {!readOnly &&
                      selectedDoc.type === 'Uploaded PDF' &&
                      onDeleteDocument && (
                      <button
                        type="button"
                        onClick={() => void handleDeleteUploadedDocument(selectedDoc)}
                        disabled={deletingDocId === selectedDoc.id}
                        className="button-xsm py-1.5 px-2.5 bg-[var(--surface-card-inset)] border border-[var(--border-card)] rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-alert)] disabled:opacity-50 flex items-center gap-1 cursor-pointer"
                        aria-label={`Delete ${selectedDoc.title}`}
                      >
                        <Trash size={14} />
                        <span>
                          {deletingDocId === selectedDoc.id ? 'Deleting...' : 'Delete'}
                        </span>
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <div className="space-y-3">
                <div className="title-4 text-[var(--text-primary)]">
                  Extracted passages ({selectedDoc.provisions.length})
                </div>
                {isLoadingSelectedChunks ? (
                  <div
                    role="status"
                    className="p-3 bg-[var(--surface-card-inset)] border border-[var(--border-subtle)] rounded-lg caption-2 text-[var(--text-muted)]"
                  >
                    Loading stored passages...
                  </div>
                ) : selectedDoc.provisions.length === 0 ? (
                  <div className="p-4 bg-[var(--surface-card-inset)] border border-[var(--border-subtle)] rounded-lg caption-2 text-[var(--text-secondary)]">
                    Click this document row to load indexed passages from PostgreSQL.
                  </div>
                ) : (
                  <div className="max-h-[500px] overflow-y-auto pr-1 space-y-2.5">
                    {selectedDoc.provisions.map((prov) => (
                      <div
                        key={prov.id}
                        className="p-3.5 bg-[var(--surface-card-inset)] border border-[var(--border-subtle)] rounded-xl space-y-1.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 caption-4 font-mono">
                          <span className="text-[var(--text-primary)] font-semibold">
                            {prov.section}
                          </span>
                          <span className="text-[var(--text-metadata)]">
                            Page {prov.page}
                            {prov.status !== 'Unknown' ? ` · ${prov.status}` : ''}
                          </span>
                        </div>
                        <p className="caption-2 font-mono text-[var(--text-secondary)] leading-relaxed">
                          {prov.text}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Collections Manager */}
      <div className="p-5 bg-[var(--surface-card)] border border-[var(--border-card)] rounded-xl space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-[var(--border-subtle)]">
          <h2 className="title-3 text-[var(--text-primary)]">Collections</h2>
          <span className="caption-4 font-mono text-[var(--text-metadata)]">
            {collections.length} collection{collections.length === 1 ? '' : 's'} ·{' '}
            {liveDocuments.length} live PDF{liveDocuments.length === 1 ? '' : 's'}
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleSubmitCreateCollection}
            className="lg:col-span-5 p-4 bg-[var(--surface-card-inset)] border border-[var(--border-subtle)] rounded-xl space-y-3"
          >
            <div className="caption-2 font-mono text-[var(--text-primary)] flex items-center gap-2">
              <FolderPlus size={16} className="text-[var(--text-metadata)]" />
              <span>Create collection</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <input
                type="text"
                value={collectionName}
                onChange={(event) => setCollectionName(event.target.value)}
                placeholder="Collection name..."
                aria-label="Research collection name"
                className="sm:col-span-2 py-2 px-3 caption-2 bg-[var(--surface-page)] border border-[var(--border-card)] rounded-lg text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
              />
              <select
                value={collectionDomain}
                onChange={(event) =>
                  setCollectionDomain(event.target.value as ResearchDomain)
                }
                aria-label="Research collection domain"
                className="py-2 px-2.5 caption-2 bg-[var(--surface-page)] border border-[var(--border-card)] rounded-lg text-[var(--text-primary)]"
              >
                <option value="academic">Academic</option>
                <option value="legal">Legal</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <div className="caption-4 font-mono text-[var(--text-muted)]">
                Include indexed PDFs:
              </div>
              {liveDocuments.length === 0 ? (
                <div className="caption-4 text-[var(--text-secondary)]">
                  Upload a PDF above first to attach it to a collection.
                </div>
              ) : (
                <div className="max-h-36 overflow-y-auto space-y-1.5 pr-1">
                  {liveDocuments.map((doc) => {
                    const checked = collectionSelectedDocIds.includes(doc.id);
                    return (
                      <label
                        key={doc.id}
                        className="flex items-center gap-2 p-2 rounded-lg bg-[var(--surface-page)] border border-[var(--border-subtle)] caption-3 cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => handleToggleDraftDocument(doc.id)}
                        />
                        <span className="text-[var(--text-primary)] truncate">
                          {doc.title}
                        </span>
                        <span className="ml-auto font-mono text-[var(--text-muted)] shrink-0">
                          {doc.id.slice(0, 8)}
                        </span>
                      </label>
                    );
                  })}
                </div>
              )}
            </div>

            {collectionError && (
              <div role="alert" className="caption-3 text-[var(--text-alert)]">
                {collectionError}
              </div>
            )}

            <button
              type="submit"
              className="button-sm w-full py-2 px-3 bg-[var(--action-primary)] text-[var(--text-on-dark)] rounded-lg hover:bg-[var(--surface-forest-elevated)] cursor-pointer"
            >
              Create collection
            </button>
          </form>

          <div className="lg:col-span-7 space-y-3">
            {collections.length === 0 ? (
              <div className="p-6 bg-[var(--surface-card-inset)] border border-[var(--border-subtle)] rounded-xl caption-2 text-[var(--text-secondary)]">
                No collections saved yet. Create a collection to group PDFs and scope Copilot queries cleanly.
              </div>
            ) : (
              collections.map((col) => {
                const isActive = col.id === activeCollectionId;
                return (
                  <div
                    key={col.id}
                    className={`p-4 rounded-xl border space-y-3 ${
                      isActive
                        ? 'bg-[var(--surface-card-inset)] border-[var(--border-sand)]'
                        : 'bg-[var(--surface-card-inset)] border-[var(--border-subtle)]'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="title-4 text-[var(--text-primary)]">
                          {col.name}
                        </span>
                        <span className="px-2 py-0.5 rounded-md bg-[var(--surface-card)] border border-[var(--border-card)] caption-4 font-mono text-[var(--text-metadata)] uppercase">
                          {col.domain}
                        </span>
                        <span className="caption-4 font-mono text-[var(--text-secondary)]">
                          {col.documentIds.length} doc
                          {col.documentIds.length === 1 ? '' : 's'}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onOpenCollectionInCopilot(col.id)}
                          className="button-xsm py-1.5 px-3 bg-[var(--action-primary)] text-[var(--text-on-dark)] hover:bg-[var(--surface-forest-elevated)] rounded-lg flex items-center gap-1.5 cursor-pointer"
                        >
                          <span>Open in Copilot</span>
                          <ArrowRight size={14} />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteCollection(col.id)}
                          aria-label={`Delete collection ${col.name}`}
                          className="p-1.5 rounded-lg bg-[var(--surface-card)] border border-[var(--border-card)] text-[var(--text-secondary)] hover:text-[var(--text-alert)] cursor-pointer"
                        >
                          <Trash size={14} />
                        </button>
                      </div>
                    </div>

                    {liveDocuments.length > 0 && (
                      <div className="flex flex-wrap gap-2">
                        {liveDocuments.map((doc) => {
                          const included = col.documentIds.includes(doc.id);
                          return (
                            <button
                              key={doc.id}
                              type="button"
                              onClick={() =>
                                onToggleCollectionDocument(col.id, doc.id)
                              }
                              aria-pressed={included}
                              className={`caption-4 font-mono py-1 px-2.5 rounded-md border transition-colors cursor-pointer ${
                                included
                                  ? 'bg-[var(--surface-forest)] text-[var(--text-on-dark)] border-[var(--accent-gold)]'
                                  : 'bg-[var(--surface-page)] text-[var(--text-secondary)] border-[var(--border-card)] hover:text-[var(--text-primary)]'
                              }`}
                            >
                              {included ? '✓ ' : '+ '}
                              {doc.title} ({doc.id.slice(0, 8)})
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
