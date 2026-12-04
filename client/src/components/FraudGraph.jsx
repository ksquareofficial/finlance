import { useEffect, useRef, useState } from 'react';
import cytoscape from 'cytoscape';

const ACCOUNT_COLOR = '#9cebd4';

export default function FraudGraph({ nodes = [], edges = [] }) {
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
            'background-color': ACCOUNT_COLOR,
            'border-width': 2,
            'border-color': '#4eaa92',
            label: 'data(label)',
            color: '#f8fafc',
            'text-background-color': '#111a22',
            'text-background-opacity': 0.9,
            'text-background-padding': '3px',
            'text-background-shape': 'roundrectangle',
            'font-size': '10px',
            'font-weight': 'bold',
            'text-valign': 'bottom',
            'text-margin-y': 8,
            width: 30,
            height: 30,
          },
        },
        {
          selector: 'node[type = "merchant"]',
          style: { shape: 'round-hexagon', 'background-color': '#7c3aed', 'border-color': '#a78bfa' },
        },
        {
          selector: 'node[flagged = "yes"]',
          style: { 'background-color': '#dc2626', 'border-width': 3, 'border-color': '#fca5a5' },
        },
        {
          selector: 'node:selected',
          style: { 'border-width': 4, 'border-color': '#facc15' },
        },
        {
          selector: 'edge',
          style: {
            width: 1.8,
            'line-color': '#64748b',
            'target-arrow-color': '#64748b',
            'target-arrow-shape': 'triangle',
            'arrow-scale': 1.1,
            'curve-style': 'bezier',
            'control-point-step-size': 44,
          },
        },
        {
          selector: 'edge[risky = "yes"]',
          style: {
            'line-color': '#ef4444',
            'target-arrow-color': '#ef4444',
            'line-style': 'dashed',
            'line-dash-pattern': [6, 3],
            width: 2.4,
          },
        },
        {
          selector: 'edge:selected',
          style: {
            label: 'data(label)',
            'font-size': '9px',
            color: '#f8fafc',
            'text-background-color': '#111a22',
            'text-background-opacity': 0.9,
            'text-background-padding': '3px',
          },
        },
      ],
      layout: {
        name: 'cose',
        animate: false,
        padding: 56,
        gravity: 0.05,
        nodeRepulsion: 500000,
        idealEdgeLength: 180,
        edgeElasticity: 20,
        componentSpacing: 160,
        numIter: 1000,
      },
    });

    cy.on('tap', 'node', (evt) => {
      setSelectedNode(evt.target.data());
    });

    return () => cy.destroy();
  }, [nodes, edges]);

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
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}><span style={{ width: 9, height: 9, borderRadius: 2, background: '#7c3aed', display: 'inline-block' }} /> Merchant</span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}><span style={{ width: 9, height: 9, borderRadius: 99, background: '#ef4444', display: 'inline-block' }} /> Flagged Entity</span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}><span style={{ width: 14, height: 2, background: '#ef4444', display: 'inline-block' }} /> Risky Transfer</span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}><span style={{ width: 14, height: 2, background: '#64748b', display: 'inline-block' }} /> Normal Transfer</span>
        </div>
      </div>
      <div
        ref={containerRef}
        aria-label="Interactive Transaction Fraud Network Graph"
        style={{ width: '100%', height: '440px', border: '1px solid var(--border)', borderRadius: 8, background: 'var(--surface)' }}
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
