import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import API_BASE from '../config';

const money = value => '₹' + Number(value).toLocaleString('en-IN');
function status(tx) {
  if (tx?.score == null) return 'Unscored';
  return tx.score < 90 ? 'Abnormal' : 'Normal';
}

function Timeline({ account }) {
  const rows = account.transactions;
  const [selected, select] = useState(rows.length - 1);
  if (!rows.length) return <p>No transactions yet.</p>;
  const max = Math.max(1, ...rows.map(tx => tx.amount));
  const start = Date.parse(rows[0].timestamp);
  const span = Date.parse(rows.at(-1).timestamp) - start;
  const x = tx => span ? 32 + 536 * (Date.parse(tx.timestamp) - start) / span : 300;
  const y = amount => 135 - 112 * amount / max;
  const points = rows.map(tx => x(tx) + ',' + y(tx.amount)).join(' ');
  let total = 0;
  const baseline = rows.map((tx, i) => {
    const point = i ? x(tx) + ',' + y(total / i) : '';
    total += tx.amount;
    return point;
  }).join(' ');
  const tx = rows[selected];
  return <section className="card">
    <h2>{account.fullName} · transaction activity</h2>
    <p>Amount over time · dashed line shows the mean of earlier payments in this view.</p>
    <svg viewBox="0 0 600 155" width="100%" role="group" aria-label="Transaction amounts over time">
      <polyline points={baseline} fill="none" stroke="#a7bbc8" strokeDasharray="5 4" />
      <polyline points={points} fill="none" stroke="#669c90" strokeWidth="2" />
      {rows.map((t,i) => <circle key={t.txId} cx={x(t)} cy={y(t.amount)} r={selected === i ? 7 : 5}
        fill={status(t) === 'Abnormal' ? '#ff8795' : '#9cebd4'} stroke={selected === i ? 'white' : 'none'}
        role="button" tabIndex={0} aria-label={t.txId+' '+status(t)} onClick={() => select(i)}
        onKeyDown={e => { if (['Enter',' '].includes(e.key)) { e.preventDefault(); select(i); } }} />)}
    </svg>
    <label>Inspect transaction<select value={selected} onChange={e => select(Number(e.target.value))}>
      {rows.map((t,i) => <option value={i} key={t.txId}>{new Date(t.timestamp).toLocaleDateString()} · {money(t.amount)} · {status(t)}</option>)}
    </select></label>
    <p>{tx.fromAccount} → {tx.toAccount}</p>
    <p>{tx.txId} · {status(tx)} · Integrity Index {tx.score ?? 'unavailable'}</p>
    {tx.reasons.map(reason => <p key={reason}>{reason}</p>)}
  </section>;
}

export default function CustomerActivity() {
  const {user,getAuthHeaders} = useAuth();
  const [accounts,setAccounts] = useState(null);
  const [error,setError] = useState('');
  const [sort,setSort] = useState('recent');
  const [filter,setFilter] = useState('All');
  const [params] = useSearchParams();
  const [active,setActive] = useState('');
  const requested = params.get('account');
  const allowed = user?.isMasterAdmin || (user?.adminVerified && ['dual','verifier'].includes(user.role));
  useEffect(() => {
    if (!allowed) return;
    const controller = new AbortController();
    fetch(API_BASE+'/api/analytics/customer-activity',{headers:getAuthHeaders(),signal:controller.signal})
      .then(async response => {
        if (!response.ok) throw Error('Unable to load account activity ('+response.status+').');
        setAccounts((await response.json()).accounts);
      }).catch(err => { if (!controller.signal.aborted) setError(err.message); });
    return () => controller.abort();
  },[allowed,getAuthHeaders,user?.username]);
  if (!allowed) return <p>An approved auditor or administrator account is required.</p>;
  if (error || !accounts) return <p role="status">{error || 'Loading account activity…'}</p>;
  const latest = account => account.transactions.at(-1);
  const visible = accounts.filter(a => filter === 'All' || status(latest(a)) === filter)
    .sort((a,b) => sort === 'recent' ? (latest(b)?.timestamp || '').localeCompare(latest(a)?.timestamp || '')
      : a[sort].localeCompare(b[sort]));
  const current = visible.find(a => a.username === active) || visible.find(a => a.accountId === requested) || visible[0];
  if (requested && !accounts.some(a => a.accountId === requested)) return <p>No customer profile is linked to this account. <a href="/users">View users</a></p>;
  return <div style={{display:'grid',gap:'1rem'}}>
    <h1>Users</h1>
    <label>Sort users<select value={sort} onChange={e => setSort(e.target.value)}>
      <option value="recent">Most recent transaction</option><option value="fullName">Name (A-Z)</option><option value="username">Username (A-Z)</option>
    </select></label>
    <label>Latest activity<select value={filter} onChange={e => setFilter(e.target.value)}>
      {['All','Normal','Abnormal','Unscored'].map(s => <option key={s}>{s}</option>)}
    </select></label>
    {current ? <><label>Account<select value={current.username} onChange={e => setActive(e.target.value)}>
      {visible.map(a => <option key={a.username} value={a.username}>{a.fullName} · @{a.username} · {status(latest(a))}{a.demo ? ' · Demo' : ''}</option>)}
    </select></label><Timeline account={current} key={current.username}/></> : <p>No users match this filter.</p>}
  </div>;
}
