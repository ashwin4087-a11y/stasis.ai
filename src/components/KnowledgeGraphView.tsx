import React, { useState } from 'react';
import { GraphNode, GraphEdge } from '../types/stasis';
import {
  ViewPreviewState,
  WorkspaceStateToolbar,
  WorkspaceSkeleton,
  WorkspaceEmptyState,
  WorkspaceErrorState,
} from './shared/WorkspaceStates';

interface KnowledgeGraphViewProps {
  nodes: GraphNode[];
  edges: GraphEdge[];
}

export const KnowledgeGraphView: React.FC<KnowledgeGraphViewProps> = ({
  nodes,
  edges,
}) => {
  const [viewState, setViewState] = useState<ViewPreviewState>('ready');
  const [selectedNodeId, setSelectedNodeId] = useState<string>('NODE-RULE-51');
  const [edgeFilter, setEdgeFilter] = useState<string>('ALL');

  const selectedNode =
    nodes.find((n) => n.id === selectedNodeId) || nodes[0];

  const connectedEdges = edges.filter(
    (e) =>
      (e.source === selectedNode.id || e.target === selectedNode.id) &&
      (edgeFilter === 'ALL' || e.type === edgeFilter)
  );

  // Forest Green × Sand Beige Node Palette
  const getNodeColor = (type: GraphNode['type']) => {
    switch (type) {
      case 'Act':
        return {
          fill: '#203D32',
          stroke: '#9BA58A',
          textColor: '#F6F2E9',
          subColor: '#E9DFC9',
        };
      case 'Rule':
        return {
          fill: '#304D40',
          stroke: '#E9DFC9',
          textColor: '#F6F2E9',
          subColor: '#E9DFC9',
        };
      case 'Provision':
        return {
          fill: '#172F27',
          stroke: '#9BA58A',
          textColor: '#F6F2E9',
          subColor: '#E9DFC9',
        };
      case 'Amendment':
        return {
          fill: '#B98261',
          stroke: '#E9DFC9',
          textColor: '#F6F2E9',
          subColor: '#F6F2E9',
        };
      case 'Notification':
        return {
          fill: '#293B30',
          stroke: '#9BA58A',
          textColor: '#F6F2E9',
          subColor: '#E9DFC9',
        };
      case 'Exception':
        return {
          fill: '#172F27',
          stroke: '#B98261',
          textColor: '#F6F2E9',
          subColor: '#B98261',
        };
      default:
        return {
          fill: '#203D32',
          stroke: '#304D40',
          textColor: '#F6F2E9',
          subColor: '#E9DFC9',
        };
    }
  };

  const getEdgeStroke = (type: GraphEdge['type']) => {
    switch (type) {
      case 'conflicts_with':
      case 'amends':
        return '#B98261';
      case 'commences':
      case 'qualifies':
        return '#9BA58A';
      case 'authorises':
      case 'implements':
        return '#E9DFC9';
      default:
        return '#9BA58A';
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-6 border-b border-[var(--border-subtle)]">
        <div>
          <div className="caption-3 font-mono text-[var(--text-metadata)] mb-1">
            02. LEGAL KNOWLEDGE GRAPH · RELATIONAL PROVENANCE & INSTRUMENT
            HIERARCHY
          </div>
          <h1 className="heading-4 text-[var(--text-primary)]">
            Statutory relationship and amendment graph.
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 bg-[var(--surface-card)] border border-[var(--border-card)] rounded-xl">
          {[
            'ALL',
            'authorises',
            'implements',
            'amends',
            'commences',
            'qualifies',
            'conflicts_with',
          ].map((type) => (
            <button
              key={type}
              type="button"
              onClick={() => setEdgeFilter(type)}
              className={`button-xsm py-2 px-3 rounded-lg active:scale-[0.98] transition-[transform,opacity,background-color] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--action-primary)] ${
                edgeFilter === type
                  ? 'bg-[var(--surface-card-elevated)] text-[var(--text-primary)] border border-[var(--border-sand)]/35'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--surface-card-inset)]'
              }`}
            >
              {type === 'ALL' ? 'All edges' : type}
            </button>
          ))}
        </div>
      </div>

      <WorkspaceStateToolbar
        viewState={viewState}
        onChangeState={setViewState}
      />

      {viewState === 'loading' && <WorkspaceSkeleton variant="graph" />}

      {viewState === 'empty' && (
        <WorkspaceEmptyState
          title="No statutory relationship nodes match the current filter"
          description="Reset the edge filter to inspect how Central Acts, Rules, Amendment Notifications, Commencement Orders and State Provisos connect."
          actionLabel="Show all relationship edges"
          onAction={() => {
            setEdgeFilter('ALL');
            setViewState('ready');
          }}
        />
      )}

      {viewState === 'error' && (
        <WorkspaceErrorState
          title="Knowledge graph edge traversal failed"
          explanation="A cyclic reference between an amending rule and a pending commencement notification prevented the graph layout from resolving."
          nextStep="Restore the verified statutory hierarchy snapshot to inspect node provenance."
          onRetry={() => setViewState('ready')}
        />
      )}

      {viewState === 'ready' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Interactive Graph Canvas on Deep Forest Background */}
          <div className="lg:col-span-2 p-6 bg-[var(--surface-card)] border border-[var(--border-card)] rounded-3xl overflow-x-auto space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 caption-2 text-[var(--text-secondary)]">
              <span>
                Select any legal node to inspect connected amendments, rules,
                exceptions and notifications
              </span>
              <span className="font-mono text-[var(--text-metadata)]">
                {nodes.length} verified nodes · {edges.length} provenance edges
              </span>
            </div>

            <svg
              viewBox="0 0 1120 520"
              role="img"
              aria-label="Statutory relationship knowledge graph connecting Acts, Rules, Amendments, Notifications and Exceptions"
              className="w-full h-[440px] bg-[var(--surface-card-inset)] rounded-lg border border-[var(--border-subtle)] select-none"
            >
              <defs>
                <marker
                  id="arrow-forest"
                  viewBox="0 0 10 10"
                  refX="22"
                  refY="5"
                  markerWidth="6"
                  markerHeight="6"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 1 L 10 5 L 0 9 z" fill="#E9DFC9" />
                </marker>
              </defs>

              {/* Edges */}
              {edges
                .filter((e) => edgeFilter === 'ALL' || e.type === edgeFilter)
                .map((edge) => {
                  const sourceNode = nodes.find((n) => n.id === edge.source);
                  const targetNode = nodes.find((n) => n.id === edge.target);
                  if (!sourceNode || !targetNode) return null;

                  const isHighlighted =
                    sourceNode.id === selectedNode.id ||
                    targetNode.id === selectedNode.id;
                  const strokeColor = getEdgeStroke(edge.type);
                  const midX = (sourceNode.x + targetNode.x) / 2;
                  const midY = (sourceNode.y + targetNode.y) / 2;

                  return (
                    <g key={edge.id} opacity={isHighlighted ? 1 : 0.45}>
                      <line
                        x1={sourceNode.x}
                        y1={sourceNode.y}
                        x2={targetNode.x}
                        y2={targetNode.y}
                        stroke={strokeColor}
                        strokeWidth={isHighlighted ? 2.2 : 1.3}
                        strokeDasharray={
                          edge.type === 'conflicts_with' ? '6 4' : undefined
                        }
                        markerEnd="url(#arrow-forest)"
                      />
                      <rect
                        x={midX - 52}
                        y={midY - 11}
                        width={104}
                        height={22}
                        rx={4}
                        fill="#172F27"
                        stroke={strokeColor}
                        strokeWidth={1}
                      />
                      <text
                        x={midX}
                        y={midY + 4}
                        textAnchor="middle"
                        fill="#F6F2E9"
                        fontSize="10"
                        fontFamily="Geist Mono, monospace"
                      >
                        {edge.type}
                      </text>
                    </g>
                  );
                })}

              {/* Nodes */}
              {nodes.map((node) => {
                const style = getNodeColor(node.type);
                const isSelected = node.id === selectedNode.id;
                const isNeighbor = edges.some(
                  (e) =>
                    (e.source === selectedNode.id && e.target === node.id) ||
                    (e.target === selectedNode.id && e.source === node.id)
                );

                return (
                  <g
                    key={node.id}
                    transform={`translate(${node.x}, ${node.y})`}
                    onClick={() => setSelectedNodeId(node.id)}
                    className="cursor-pointer"
                    opacity={isSelected || isNeighbor ? 1 : 0.72}
                  >
                    <rect
                      x={-110}
                      y={-32}
                      width={220}
                      height={64}
                      rx={8}
                      fill={style.fill}
                      stroke={isSelected ? '#B98261' : style.stroke}
                      strokeWidth={isSelected ? 3 : 1.5}
                    />
                    <text
                      x={-96}
                      y={-12}
                      fill={style.subColor}
                      fontSize="10"
                      fontFamily="Geist Mono, monospace"
                    >
                      {node.type.toUpperCase()} · {node.jurisdiction}
                    </text>
                    <text
                      x={-96}
                      y={6}
                      fill={style.textColor}
                      fontSize="11.5"
                      fontWeight="600"
                      fontFamily="Geist, sans-serif"
                    >
                      {node.label.length > 28
                        ? node.label.slice(0, 27) + '…'
                        : node.label}
                    </text>
                    <text
                      x={-96}
                      y={22}
                      fill={style.subColor}
                      fontSize="9.5"
                      fontFamily="Geist Mono, monospace"
                    >
                      {node.effectiveRange.length > 30
                        ? node.effectiveRange.slice(0, 29) + '…'
                        : node.effectiveRange}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>

          {/* Selected Node & Connected Provenance Inspector */}
          <div className="p-6 bg-[var(--surface-card)] border border-[var(--border-card)] rounded-3xl space-y-6">
            <div className="pb-4 border-b border-[var(--border-subtle)] space-y-1">
              <div className="caption-3 font-mono text-[var(--action-primary)]">
                SELECTED NODE · {selectedNode.type.toUpperCase()} ·{' '}
                {selectedNode.jurisdiction}
              </div>
              <h2 className="title-1 text-[var(--text-primary)]">{selectedNode.label}</h2>
              <div className="caption-3 font-mono text-[var(--text-secondary)]">
                Citation: {selectedNode.citation}
              </div>
              <div className="caption-3 font-mono text-[var(--text-metadata)]">
                Valid time: {selectedNode.effectiveRange}
              </div>
              <p className="body-6 text-[var(--text-secondary)] pt-2">
                {selectedNode.summary}
              </p>
            </div>

            <div className="space-y-3" data-lenis-prevent>
              <div className="title-4 text-[var(--text-primary)]">
                Connected legal edges ({connectedEdges.length})
              </div>

              {connectedEdges.length === 0 ? (
                <div className="p-4 bg-[var(--surface-card-inset)] border border-[var(--border-subtle)] rounded-lg caption-2 text-[var(--text-muted)]">
                  No edges of type &ldquo;{edgeFilter}&rdquo; connect to this
                  node. Select &ldquo;All edges&rdquo; to inspect all
                  relationships.
                </div>
              ) : (
                connectedEdges.map((edge) => {
                  const otherNodeId =
                    edge.source === selectedNode.id ? edge.target : edge.source;
                  const otherNode = nodes.find((n) => n.id === otherNodeId);
                  const directionLabel =
                    edge.source === selectedNode.id
                      ? `Outgoing: ${edge.type} →`
                      : `Incoming: ← ${edge.type}`;

                  return (
                    <div
                      key={edge.id}
                      onClick={() =>
                        otherNode && setSelectedNodeId(otherNode.id)
                      }
                      className="p-4 bg-[var(--surface-card-inset)] border border-[var(--border-subtle)] hover:border-[var(--border-sand)]/40 rounded-lg cursor-pointer transition-colors duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] space-y-2"
                    >
                      <div className="flex items-center justify-between caption-3 font-mono">
                        <span className="text-[var(--text-metadata)]">{directionLabel}</span>
                        <span className="text-[var(--text-secondary)]">{edge.status}</span>
                      </div>
                      <div className="title-4 text-[var(--text-primary)]">
                        {otherNode?.label}
                      </div>
                      <div className="caption-2 font-mono text-[var(--text-secondary)]">
                        &ldquo;{edge.provenancePassage}&rdquo;
                      </div>
                      <div className="caption-4 font-mono text-[var(--text-muted)]">
                        Provenance: {edge.provenanceDoc} · Valid:{' '}
                        {edge.validRange}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
