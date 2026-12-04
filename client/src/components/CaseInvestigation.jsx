import { useState } from 'react';
import { Link } from 'react-router-dom';
import FraudGraph from './FraudGraph';
import { useAuth } from '../context/AuthContext';
import API_BASE from '../config';

export function CaseTrace({ graph, alert, onClose }) {
  const [focus, setFocus] = useState(alert.txId);
  const origin = { id: alert.txId || String(alert._id), source: alert.fromAccount, target: alert.toAccount,
    timestamp: alert.timestamp || alert.createdAt, channel: alert.channel, amount: alert.amount, riskScore: alert.integrityScore, risky: true };
  const around = new Set([origin.source, origin.target]);
  const rows = [origin, ...graph.edges.filter(e => e.id !== origin.id && (around.has(e.source) || around.has(e.target)))]
    .sort((a,b) => (a.timestamp || '').localeCompare(b.timestamp || ''));
  const ids = new Set(rows.flatMap(e => [e.source,e.target]));
  const byId = new Map(graph.nodes.map(n => [n.id,n]));
  const nodes = [...ids].map(id => byId.get(id) || {id,label:id,type:'account',flagged:true});
  const selected = rows.find(e => e.id === focus) || origin;
  return <section className="card">
    <h2>Case timeline · {origin.id}</h2>
    <p>Transfers touching either endpoint of this alert in the current map.</p>
    <button className="btn btn-outline" onClick={onClose}>Show full network</button>
    <FraudGraph nodes={nodes} edges={rows} highlightedId={selected.id}/>
    <ol>{rows.map(row => {
      const delta = (Date.parse(row.timestamp) - Date.parse(origin.timestamp)) / 60000;
      return <li key={row.id}><button className="btn btn-outline" aria-pressed={selected.id === row.id} onClick={() => setFocus(row.id)}>
        {row.id} · {row.source} → {row.target} · ₹{Number(row.amount).toLocaleString('en-IN')} · {row.id === origin.id ? 'Selected alert' : Number.isFinite(delta) ? Math.round(delta)+' min from alert' : 'Time unavailable'}
      </button></li>;
    })}</ol>
    <p>{selected.timestamp && new Date(selected.timestamp).toLocaleString()} · {selected.channel} · Integrity Index {selected.riskScore}</p>
    {[...new Set([selected.source,selected.target])].map(id => <p key={id}><Link to={'/users?account='+encodeURIComponent(id)}>View activity for {id}</Link></p>)}
  </section>;
}

export function FraudReplay() {
  const {getAuthHeaders} = useAuth();
  const [events,setEvents] = useState([]);
  const [count,setCount] = useState(0);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  async function start() {
    setBusy(true); setError('');
    try {
      const response = await fetch(API_BASE+'/api/analytics/replay',{headers:getAuthHeaders()});
      if (!response.ok) throw Error('Replay unavailable ('+response.status+').');
      setEvents(await response.json()); setCount(1);
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }
  const seen = events.slice(0,count);
  return <section className="card"><h2>Fraud Replay</h2>
    <p>One synthetic circular ring and three ordinary purchases. Both runs use the same UPI baseline. The connected run can see earlier transfers. Six events keep this demonstration within the rule-based scoring window.</p>
    <button className="btn" disabled={busy} onClick={start}>{busy ? 'Loading…' : count ? 'Restart replay' : 'Start replay'}</button>
    {count > 0 && <button className="btn btn-outline" disabled={count >= events.length} onClick={() => setCount(c=>c+1)}>Next transfer ({count}/{events.length})</button>}
    {error && <p role="alert">{error}</p>}
    {!!count && <><div className="home-tools">{['isolated','connected'].map(mode => {
      const first = seen.find(e => e.ring && e[mode].alert);
      const onset = events.find(e => e.ring).minute;
      return <div className="card" key={mode}><h2>{mode === 'isolated' ? 'Transaction only' : 'Graph aware'}</h2>
        <p>Rings detected: {first ? 1 : 0}/1</p><p>Legitimate transfers queued: {seen.filter(e=>!e.ring && e[mode].alert).length}</p>
        <p>First ring alert: {first ? (first.minute-onset)+' min after first ring transfer' : 'None yet'}</p>
      </div>;
    })}</div><ol>{seen.map(e=><li key={e.txId}><strong>+{e.minute} min · {e.fromAccount} → {e.toAccount} · ₹{e.amount}</strong>
      <p>{e.ring ? 'Labeled ring transfer' : 'Labeled legitimate'} · Integrity Index: transaction only {e.isolated.score}, graph aware {e.connected.score}</p>
      {e.connected.reasons.map(r=><p key={r}>{r}</p>)}</li>)}</ol></>}
  </section>;
}
