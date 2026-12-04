import { useEffect, useRef, useState } from 'react';
import cytoscape from 'cytoscape';

const ACCOUNT_COLOR = '#9cebd4';
const MERCHANT_COLOR = '#b8a4ff';
const FLAGGED_COLOR = '#ff8795';
const RISKY_EDGE_COLOR = '#f87586';
const EDGE_COLOR = '#88a0b4';

export default function FraudGraph({ nodes = [], edges = [], highlightedId }) {
  const containerRef = useRef(null);
  const [selectedNode, setSelectedNode] = useState(null);

  useEffect(() => {
    if (!containerRef.current) return;

    const elements = [
      ...nodes.map((n) => ({
        data: { id: n.id, label: n.label, type: n.type, flagged: n.flagged ? 'yes' : 'no' },
      })),
      ...edges.map((e) => ({
        data: {
          id: e.id,
          source: e.source,
          target: e.target,
          label: `Rs.${Number(e.amount || 0).toLocaleString('en-IN')}`,
          risky: e.risky ? 'yes' : 'no',
          riskScore: e.riskScore,
          highlighted: e.id === highlightedId ? 'yes' : 'no',
        },
      })),
    ];

    const cy = cytoscape({
      container: containerRef.current,
      elements,
      style: [
        {
          selector: 'node',
          style: {
            'background-color': '#23433d',
            'border-width': 2,
            'border-color': ACCOUNT_COLOR,
            label: 'data(label)',
            color: '#f8fafc',
            'text-background-color': '#111a22',
            'text-background-opacity': 0.9,
            'text-background-padding': '4px',
            'text-background-shape': 'roundrectangle',
            'font-size': 12,
            'font-weight': 600,
            'text-valign': 'bottom',
            'text-margin-y': 10,
            'text-max-width': 114,
            'text-wrap': 'ellipsis',
            width: 26,
            height: 26,
          },
        },
        {
          selector: 'node[type = "merchant"]',
          style: { shape: 'round-rectangle', 'background-color': '#3b3158', 'border-color': MERCHANT_COLOR },
        },
        {
          selector: 'node[flagged = "yes"]',
          style: { 'background-color': '#4a2935', 'border-color': FLAGGED_COLOR },
        },
        {
          selector: 'node:selected',
          style: { 'border-width': 3, 'border-color': '#f3d796', 'underlay-color': '#f3d796', 'underlay-opacity': 0.15, 'underlay-padding': 7 },
        },
        {
          selector: 'edge',
          style: {
            width: 1.5,
            'line-color': EDGE_COLOR,
            'target-arrow-color': EDGE_COLOR,
            'target-arrow-shape': 'triangle',
            'arrow-scale': 1,
            'source-distance-from-node': 4,
            'target-distance-from-node': 5,
            'curve-style': 'bezier',
            'control-point-step-size': 44,
          },
        },
        {
          selector: 'edge[risky = "yes"]',
          style: {
            'line-color': RISKY_EDGE_COLOR,
            'target-arrow-color': RISKY_EDGE_COLOR,
            'line-style': 'dashed',
            'line-dash-pattern': [7, 4],
            width: 2,
          },
        },
        {
          selector: 'edge[highlighted = "yes"]',
          style: { width: 4, 'line-color': '#f3d796', 'target-arrow-color': '#f3d796' },
        },
        {
          selector: 'edge:selected',
          style: {
            label: 'data(label)',
            width: 3,
            'font-size': 12,
            color: '#f8fafc',
            'text-background-color': '#111a22',
            'text-background-opacity': 0.9,
            'text-background-padding': '4px',
          },
        },
      ],
      layout: {
        name: 'cose',
        animate: false,
        padding: 28,
        randomize: true,
        nodeDimensionsIncludeLabels: true,
        gravity: 0.08,
        nodeRepulsion: 450000,
        idealEdgeLength: (edge) => edge.data('risky') === 'yes' ? 155 : 120,
        edgeElasticity: 80,
        componentSpacing: 64,
        numIter: 1000,
      },
    });

    cy.on('tap', 'node', (evt) => {
      setSelectedNode(evt.target.data());
    });

    return () => cy.destroy();
  }, [nodes, edges, highlightedId]);

  const connectedEdges = selectedNode
    ? edges.filter((e) => e.source === selectedNode.id || e.target === selectedNode.id)
    : [];

  if (!nodes.length) {
    return (
      <div className="card" style={{ textAlign: 'center', padding: '2.5rem', color: 'var(--text-muted)' }}>
        No transaction graph data yet. Ingest or simulate transactions to render the network.
      </div>
    );
  }

  return (
    <div className="card" style={{ padding: '1rem' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem', flexWrap: 'wrap', gap: '0.5rem' }}>
        <span style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-muted)' }}>
          {nodes.length} entities - {edges.length} transfers (click any node to inspect)
        </span>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap', fontSize: '0.7rem', color: 'var(--text-muted)' }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}><span style={{ width: 9, height: 9, borderRadius: 99, background: ACCOUNT_COLOR, display: 'inline-block' }} /> Account</span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}><span style={{ width: 9, height: 9, borderRadius: 2, background: MERCHANT_COLOR, display: 'inline-block' }} /> Merchant</span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}><span style={{ width: 9, height: 9, borderRadius: 99, background: FLAGGED_COLOR, display: 'inline-block' }} /> Flagged Entity</span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}><span style={{ width: 14, height: 0, borderTop: `2px dashed ${RISKY_EDGE_COLOR}`, display: 'inline-block' }} /> Risky Transfer</span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}><span style={{ width: 14, height: 2, background: EDGE_COLOR, display: 'inline-block' }} /> Normal Transfer</span>
        </div>
      </div>
      <div
        ref={containerRef}
        aria-label="Interactive Transaction Fraud Network Graph"
        style={{ width: '100%', height: '440px', border: '1px solid var(--border)', borderRadius: 10, backgroundColor: 'var(--bg)', backgroundImage: 'radial-gradient(var(--border) 1px, transparent 1px)', backgroundSize: '22px 22px' }}
      />
      {selectedNode && (
        <div style={{ marginTop: '0.85rem', padding: '0.85rem', borderRadius: 8, border: '1px solid var(--border)', background: 'var(--surface)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
            <strong style={{ fontSize: '0.85rem', color: selectedNode.flagged === 'yes' ? '#ef4444' : 'var(--primary)' }}>
              {selectedNode.label} ({selectedNode.type}{selectedNode.flagged === 'yes' ? ' - flagged' : ''})
            </strong>
            <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>{connectedEdges.length} linked transfer{connectedEdges.length !== 1 ? 's' : ''}</span>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', maxHeight: '150px', overflowY: 'auto' }}>
            {connectedEdges.map((e, idx) => (
              <div key={idx} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.75rem', padding: '0.35rem 0.5rem', borderRadius: 4, background: e.risky ? 'rgba(239,68,68,0.08)' : 'rgba(100,116,139,0.06)' }}>
                <span><strong>{e.id}</strong>: {e.source} -&gt; {e.target} ({e.channel || 'UPI'})</span>
                <span style={{ fontWeight: 700, color: e.risky ? '#ef4444' : 'var(--text)' }}>
                  Rs. {Number(e.amount || 0).toLocaleString('en-IN')} · Score {e.riskScore}/100
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
