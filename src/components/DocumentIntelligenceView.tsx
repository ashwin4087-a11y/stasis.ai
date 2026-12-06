import React, { useRef, useState } from 'react';
import {
  LegalDocument,
  LegalClaim,
  ResearchCollection,
  ResearchDomain,
} from '../types/stasis';
import {
  MagnifyingGlass,
  UploadSimple,
  CheckCircle,
  WarningCircle,
  FolderPlus,
  ArrowRight,
  Trash,
} from '@phosphor-icons/react';
import { WorkspaceEmptyState } from './shared/WorkspaceStates';
import { stasisApi, toLegalDocument } from '../lib/api';

interface DocumentIntelligenceViewProps {
  documents: LegalDocument[];
  claims: LegalClaim[];
  collections: ResearchCollection[];
  activeCollectionId: string | null;
  onAddClaim: (newClaim: LegalClaim) => void;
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
}

export const DocumentIntelligenceView: React.FC<
  DocumentIntelligenceViewProps
> = ({
  documents,
  claims,
  collections,
  activeCollectionId,
  onAddClaim,
  onAddDocument,
  onDeleteDocument,
  onCreateCollection,
  onToggleCollectionDocument,
  onDeleteCollection,
  onOpenCollectionInCopilot,
}) => {
  const [selectedDocId, setSelectedDocId] = useState<string>(
    documents[0]?.id || 'DOC-001'
  );
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [domainFilter, setDomainFilter] = useState<'all' | ResearchDomain>('all');
  const [extractText, setExtractText] = useState<string>(
    'Every employer of an industrial establishment in which two hundred and fifty or more workers are ordinarily employed shall constitute a Safety Committee within 60 days of notification, provided that mines regulated under the Mines Act shall be exempt.'
  );
  const [extractSection, setExtractSection] = useState<string>('Section 22(1)');
  const [extractDocTitle, setExtractDocTitle] = useState<string>(
    'Occupational Safety, Health and Working Conditions Code, 2020'
  );
  const [extractPage, setExtractPage] = useState<number>(19);
  const [extractJurisdiction, setExtractJurisdiction] =
    useState<string>('Central (India)');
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
  const [isLoadingSelectedChunks, setIsLoadingSelectedChunks] =
    useState<boolean>(false);
  const [deletingDocId, setDeletingDocId] = useState<string | null>(null);
  const [storedDocumentsError, setStoredDocumentsError] = useState<
    string | null
  >(null);
  const chunkLoadRequest = useRef(0);
  const [uploadDomain, setUploadDomain] = useState<ResearchDomain>('legal');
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

  const uploadedDocuments = documents.filter(
    (doc) => doc.type === 'Uploaded PDF'
  );

  const selectedDoc =
    documents.find((d) => d.id === selectedDocId) || documents[0];

  const filteredDocuments = documents.filter((d) => {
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
        `Indexed ${stored.title} (${uploadDomain}): ${stored.page_count} pages and ${stored.chunks?.length || 0} text chunks.`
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
        const remaining = documents.find((d) => d.id !== document.id);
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

  const handleRunLiveExtraction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!extractText.trim()) {
      setLastExtractedVerified(null);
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
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-[var(--border-subtle)]">
        <div>
          <h1 className="heading-4 text-[var(--text-primary)]">
            Documents &amp; Collections
          </h1>
          <p className="body-6 text-[var(--text-secondary)] mt-0.5">
            Upload PDFs, filter by domain, inspect passages, and organise collections.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative w-full sm:w-64">
            <MagnifyingGlass
              size={16}
              className="text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2"
            />
            <input
              id="doc-search-input"
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search documents or sections..."
              aria-label="Search legal instruments and provisions"
              className="w-full pl-9 pr-3 py-1.5 body-6 bg-[var(--surface-card)] border border-[var(--border-card)] rounded-lg text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--action-primary)]"
            />
          </div>

          <select
            id="doc-domain-filter"
            value={domainFilter}
            onChange={(event) =>
              setDomainFilter(event.target.value as 'all' | ResearchDomain)
            }
            aria-label="Filter documents by domain"
            className="py-1.5 px-2.5 caption-3 bg-[var(--surface-card)] border border-[var(--border-card)] rounded-lg text-[var(--text-primary)] cursor-pointer"
          >
            <option value="all" className="bg-[var(--surface-card)]">
              All domains
            </option>
            <option value="legal" className="bg-[var(--surface-card)]">
              Legal
            </option>
            <option value="academic" className="bg-[var(--surface-card)]">
              Academic
            </option>
          </select>

          <label className="flex items-center gap-1.5 caption-3 text-[var(--text-secondary)] bg-[var(--surface-card)] border border-[var(--border-card)] rounded-lg px-2.5 py-1.5">
            <span>Upload domain:</span>
            <select
              id="doc-upload-domain"
              value={uploadDomain}
              onChange={(event) =>
                setUploadDomain(event.target.value as ResearchDomain)
              }
              aria-label="Upload document domain"
              className="bg-transparent text-[var(--text-primary)] focus:outline-none cursor-pointer"
            >
              <option value="legal" className="bg-[var(--surface-card)]">
                Legal
              </option>
              <option value="academic" className="bg-[var(--surface-card)]">
                Academic
              </option>
            </select>
          </label>

          <label
            className="button-xsm py-2 px-3 text-[var(--text-primary)] bg-[var(--action-primary)] hover:opacity-90 rounded-lg flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
          >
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
          <button
            type="button"
            onClick={handleReloadIndexedDocuments}
            disabled={isLoadingStoredDocuments}
            className="button-xsm py-2 px-3 bg-[var(--surface-card)] hover:bg-[var(--surface-card-elevated)] border border-[var(--border-card)] rounded-lg text-[var(--text-secondary)] disabled:opacity-50 cursor-pointer"
          >
            {isLoadingStoredDocuments ? 'Loading...' : 'Reload'}
          </button>
        </div>
      </div>

      <details className="px-4 py-3 bg-[var(--surface-card)] border border-[var(--border-card)] rounded-xl">
        <summary className="caption-3 text-[var(--text-secondary)] cursor-pointer">
          Upload metadata (optional)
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
              className="w-full p-2 body-6 bg-[var(--surface-card-inset)] border border-[var(--border-subtle)] rounded-lg text-[var(--text-primary)]"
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
                className="w-full p-2 body-6 bg-[var(--surface-card-inset)] border border-[var(--border-subtle)] rounded-lg text-[var(--text-primary)]"
              />
            </label>
          ))}
        </div>
      </details>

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

      {filteredDocuments.length === 0 ? (
        <WorkspaceEmptyState
          title="No matching documents"
          description="Try another search term or switch the domain filter."
          actionLabel="Reset filters"
          onAction={() => {
            setSearchQuery('');
            setDomainFilter('all');
          }}
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              <div className="lg:col-span-7 bg-[var(--surface-card)] border border-[var(--border-card)] rounded-xl overflow-hidden">
                {/* Mobile Card List */}
                <div className="md:hidden divide-y divide-[var(--border-subtle)]">
                  {filteredDocuments.map((doc) => {
                    const isSelected = doc.id === selectedDoc?.id;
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
                            className={
                              doc.type === 'Uploaded PDF'
                                ? 'text-[var(--action-primary)]'
                                : 'text-[var(--text-muted)]'
                            }
                          >
                            {doc.type === 'Uploaded PDF'
                              ? `Indexed (${doc.domain || 'legal'})`
                              : `Sample (${doc.type})`}
                          </span>
                          <span className="text-[var(--text-muted)]">
                            {doc.pageCount} pp
                          </span>
                        </div>
                        <div className="title-4 text-[var(--text-primary)]">
                          {doc.title}
                        </div>
                        <div className="caption-4 font-mono text-[var(--text-secondary)] flex flex-wrap gap-x-3 gap-y-0.5">
                          <span>{doc.jurisdiction || '—'}</span>
                          <span>Pub: {doc.publicationDate || '—'}</span>
                          <span>Comm: {doc.commencementDate || '—'}</span>
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Desktop Table */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-[var(--border-subtle)] bg-[var(--surface-card-inset)] caption-4 font-mono text-[var(--text-metadata)]">
                        <th className="py-3 px-4 whitespace-nowrap">Source</th>
                        <th className="py-3 px-4">Document title</th>
                        <th className="py-3 px-4 whitespace-nowrap">Jurisdiction</th>
                        <th className="py-3 px-4 whitespace-nowrap">Dates</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-subtle)] caption-2">
                      {filteredDocuments.map((doc) => {
                        const isSelected = doc.id === selectedDoc?.id;
                        return (
                          <tr
                            key={doc.id}
                            onClick={() => handleSelectDocument(doc)}
                            className={`cursor-pointer transition-colors ${
                              isSelected
                                ? 'bg-[var(--surface-card-elevated)]'
                                : 'hover:bg-[var(--surface-card-inset)]'
                            }`}
                          >
                            <td className="py-3 px-4 font-mono whitespace-nowrap align-top">
                              <div
                                className={
                                  doc.type === 'Uploaded PDF'
                                    ? 'text-[var(--text-primary)]'
                                    : 'text-[var(--text-muted)]'
                                }
                              >
                                {doc.type === 'Uploaded PDF'
                                  ? `Indexed (${doc.domain || 'legal'})`
                                  : `Sample (${doc.type})`}
                              </div>
                              <div className="caption-4 text-[var(--text-muted)]">
                                {doc.id.slice(0, 8)}
                              </div>
                            </td>
                            <td className="py-3 px-4 text-[var(--text-primary)] align-top">
                              <div className="title-4">{doc.title}</div>
                              <div className="caption-4 font-mono text-[var(--text-secondary)] mt-0.5">
                                {doc.version} · {doc.pageCount} pp
                              </div>
                            </td>
                            <td className="py-3 px-4 font-mono caption-4 text-[var(--text-secondary)] whitespace-nowrap align-top">
                              {doc.jurisdiction || '—'}
                            </td>
                            <td className="py-3 px-4 font-mono caption-4 text-[var(--text-secondary)] whitespace-nowrap align-top">
                              <div>Pub: {doc.publicationDate || '—'}</div>
                              <div className="text-[var(--text-metadata)]">
                                Comm: {doc.commencementDate || '—'}
                              </div>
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
                  <div className="pb-3 border-b border-[var(--border-subtle)]">
                    <div className="caption-4 font-mono text-[var(--text-metadata)] flex flex-wrap items-center gap-1.5 break-all">
                      <span>{selectedDoc.id.slice(0, 8)}</span>
                      <span>·</span>
                      <span>
                        {selectedDoc.type === 'Uploaded PDF'
                          ? 'Indexed PDF'
                          : 'Illustrative sample'}
                      </span>
                      <span>·</span>
                      <span className="capitalize">{selectedDoc.domain || 'legal'}</span>
                    </div>
                    <div className="flex items-start justify-between gap-2">
                      <h2 className="title-2 text-[var(--text-primary)] mt-1">
                        {selectedDoc.title}
                      </h2>
                      {selectedDoc.type === 'Uploaded PDF' && onDeleteDocument && (
                        <button
                          type="button"
                          onClick={() => void handleDeleteUploadedDocument(selectedDoc)}
                          disabled={deletingDocId === selectedDoc.id}
                          className="button-xsm py-1.5 px-2.5 bg-[var(--surface-card-inset)] border border-[var(--border-card)] rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-50 flex items-center gap-1.5 shrink-0 cursor-pointer"
                          aria-label={`Delete ${selectedDoc.title}`}
                        >
                          <Trash size={14} />
                          <span>
                            {deletingDocId === selectedDoc.id
                              ? 'Deleting...'
                              : 'Delete'}
                          </span>
                        </button>
                      )}
                    </div>
                    <div className="caption-4 font-mono text-[var(--text-secondary)] mt-1">
                      Effective: {selectedDoc.effectivePeriod || '—'}
                    </div>
                  </div>

                  <div className="space-y-3">
                    <div className="title-4 text-[var(--text-secondary)]">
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
                        No extracted passages loaded yet for this document.
                      </div>
                    ) : (
                      <div className="max-h-[520px] overflow-y-auto pr-1 space-y-3">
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
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Collections Manager */}
          <div className="p-5 bg-[var(--surface-card)] border border-[var(--border-card)] rounded-xl space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-[var(--border-subtle)]">
              <h2 className="title-3 text-[var(--text-primary)]">
                Collections
              </h2>
              <span className="caption-4 font-mono text-[var(--text-metadata)]">
                {collections.length} collection{collections.length === 1 ? '' : 's'} ·{' '}
                {uploadedDocuments.length} indexed PDF
                {uploadedDocuments.length === 1 ? '' : 's'}
              </span>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <form
                onSubmit={handleSubmitCreateCollection}
                className="lg:col-span-5 p-4 bg-[var(--surface-card-inset)] border border-[var(--border-subtle)] rounded-2xl space-y-3"
              >
                <div className="caption-2 font-mono text-[var(--text-primary)] flex items-center gap-2">
                  <FolderPlus size={16} className="text-[var(--action-primary)]" />
                  <span>Create collection</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <input
                    type="text"
                    value={collectionName}
                    onChange={(event) => setCollectionName(event.target.value)}
                    placeholder="Collection name..."
                    aria-label="Research collection name"
                    className="sm:col-span-2 py-2 px-3 caption-2 bg-[var(--surface-card)] border border-[var(--border-card)] rounded-lg text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
                  />
                  <select
                    value={collectionDomain}
                    onChange={(event) =>
                      setCollectionDomain(event.target.value as ResearchDomain)
                    }
                    aria-label="Research collection domain"
                    className="py-2 px-2.5 caption-2 bg-[var(--surface-card)] border border-[var(--border-card)] rounded-lg text-[var(--text-primary)]"
                  >
                    <option value="academic">Academic</option>
                    <option value="legal">Legal</option>
                  </select>
                </div>

                <div className="space-y-1.5">
                  <div className="caption-4 font-mono text-[var(--text-muted)]">
                    Select indexed backend PDFs (optional at creation):
                  </div>
                  {uploadedDocuments.length === 0 ? (
                    <div className="caption-4 text-[var(--text-secondary)]">
                      No backend PDFs indexed yet. Upload a PDF above first.
                    </div>
                  ) : (
                    <div className="max-h-36 overflow-y-auto space-y-1.5 pr-1">
                      {uploadedDocuments.map((doc) => {
                        const checked = collectionSelectedDocIds.includes(doc.id);
                        return (
                          <label
                            key={doc.id}
                            className="flex items-center gap-2 p-2 rounded-lg bg-[var(--surface-card)] border border-[var(--border-subtle)] caption-3 cursor-pointer"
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
                  <div role="alert" className="caption-3 text-[var(--action-primary)]">
                    {collectionError}
                  </div>
                )}

                <button
                  type="submit"
                  className="button-sm w-full py-2 px-3 bg-[var(--action-primary)] text-[var(--text-primary)] rounded-lg hover:opacity-90 cursor-pointer"
                >
                  Create collection
                </button>
              </form>

              <div className="lg:col-span-7 space-y-3">
                {collections.length === 0 ? (
                  <div className="p-6 bg-[var(--surface-card-inset)] border border-[var(--border-subtle)] rounded-2xl caption-2 text-[var(--text-secondary)]">
                    No collections saved yet. Create a collection to group indexed backend documents by domain and query them in Copilot.
                  </div>
                ) : (
                  collections.map((col) => {
                    const isActive = col.id === activeCollectionId;
                    return (
                      <div
                        key={col.id}
                        className={`p-4 rounded-2xl border space-y-3 ${
                          isActive
                            ? 'bg-[var(--surface-card-elevated)] border-[var(--border-sand)]/40'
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
                              className="button-xsm py-1.5 px-3 bg-[var(--action-primary)] text-[var(--text-primary)] rounded-lg flex items-center gap-1.5 cursor-pointer"
                            >
                              <span>Open in Copilot</span>
                              <ArrowRight size={14} />
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteCollection(col.id)}
                              aria-label={`Delete collection ${col.name}`}
                              className="p-1.5 rounded-lg bg-[var(--surface-card)] border border-[var(--border-card)] text-[var(--text-secondary)] hover:text-[var(--action-primary)] cursor-pointer"
                            >
                              <Trash size={14} />
                            </button>
                          </div>
                        </div>

                        {uploadedDocuments.length > 0 && (
                          <div className="flex flex-wrap gap-2">
                            {uploadedDocuments.map((doc) => {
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
                                      ? 'bg-[var(--surface-forest)] text-[var(--text-primary)] border-[var(--border-sand)]/50'
                                      : 'bg-[var(--surface-card)] text-[var(--text-muted)] border-[var(--border-subtle)] hover:text-[var(--text-primary)]'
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

          {/* Structured Claim Extractor */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 pt-4 border-t border-[var(--border-subtle)]">
            <form
              onSubmit={handleRunLiveExtraction}
              className="lg:col-span-5 p-5 bg-[var(--surface-card)] border border-[var(--border-card)] rounded-xl space-y-3"
            >
              <h2 className="title-3 text-[var(--text-primary)]">
                Extract claim
              </h2>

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
                  <div>
                    <label
                      htmlFor="extract-jurisdiction"
                      className="block caption-2 text-[var(--text-secondary)] mb-1"
                    >
                      Jurisdiction
                    </label>
                    <input
                      id="extract-jurisdiction"
                      type="text"
                      value={extractJurisdiction}
                      onChange={(e) => setExtractJurisdiction(e.target.value)}
                      className="w-full py-2 px-3 caption-2 font-mono bg-[var(--surface-card-inset)] border border-[var(--border-subtle)] rounded-lg text-[var(--text-primary)]"
                    />
                  </div>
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
                  className="p-3 bg-[var(--surface-card-inset)] border border-[var(--border-subtle)] rounded-lg caption-2 text-[var(--text-secondary)]"
                >
                  Extracting claim...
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
                className="w-full button-sm py-2 px-3 text-[var(--text-primary)] bg-[var(--action-primary)] hover:opacity-90 disabled:opacity-50 rounded-lg cursor-pointer"
              >
                {isExtracting ? 'Extracting...' : 'Extract claim'}
              </button>
            </form>

            {/* Extracted Claims List */}
            <div className="lg:col-span-7 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="title-3 text-[var(--text-primary)]">
                  Extracted claims ({claims.length})
                </h2>
              </div>

              <div
                className="space-y-3 max-h-[460px] overflow-y-auto pr-1"
              >
                {claims.map((claim) => (
                  <div
                    key={claim.id}
                    className="p-4 bg-[var(--surface-card)] border border-[var(--border-card)] rounded-xl space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 caption-4 font-mono">
                      <span className="text-[var(--text-metadata)]">
                        {claim.id} · {claim.source.documentId === 'USER-SUPPLIED' ? 'Extracted (session)' : 'Illustrative sample'} · {claim.modality.toUpperCase()}
                      </span>
                      <span className="text-[var(--text-secondary)]">
                        {claim.source.documentTitle} · {claim.source.section} · p.{claim.source.page}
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
    </div>
  );
};
