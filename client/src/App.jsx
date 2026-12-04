import React, { Suspense, lazy } from 'react';
import { BrowserRouter as Router, Routes, Route, Link, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import Navbar from './components/Navbar';

const CustomerActivity = lazy(() => import('./pages/CustomerActivity'));
const VerificationPage = lazy(() => import('./components/VerificationPage'));
const CreateRecord = lazy(() => import('./components/CreateRecord'));
const BulkUpload = lazy(() => import('./components/BulkUpload'));
const Profile = lazy(() => import('./pages/Profile'));
const Login = lazy(() => import('./pages/Login'));
const Register = lazy(() => import('./pages/Register'));
const AuthGate = lazy(() => import('./pages/AuthGate'));
const AdminDashboard = lazy(() => import('./pages/AdminDashboard'));
const VerifierDashboard = lazy(() => import('./pages/VerifierDashboard'));

// Guard: redirect logged-in users away from login/register
function GuestOnly({ children }) {
  const { user } = useAuth();
  return user ? <Navigate to="/profile" replace /> : children;
}

// Guard: show AuthGate to guests on /profile
function PrivateRoute({ children }) {
  const { user } = useAuth();
  return user ? children : <AuthGate />;
}

const FAQ_ITEMS = [
  {
    q: 'What is FinLance?',
    a: 'FinLance is a real-time behavioral anomaly and connected transaction-graph engine. Instead of checking payments one by one in isolation, it connects accounts, devices, IPs, and merchants to catch coordinated financial fraud before money is lost.',
  },
  {
    q: 'How does FinLance detect coordinated fraud?',
    a: 'Every ingested transaction is scored across 7 behavioral and graph signals plus a pure-JS Isolation Forest model. It catches account takeovers, rapid pass-through mule chains, circular laundering loops, shared-device rings, and fake merchant fan-in.',
  },
  {
    q: 'How do you avoid blocking legitimate transactions?',
    a: 'Transactions are evaluated against each account\'s own rolling behavioral baseline, not just rigid global limits. Clean payments scoring 95 or above go straight through Express Approval, while investigator decisions feed back into account trust scores.',
  },
  {
    q: 'What is Mint Invoice Verification?',
    a: 'For manual or B2B audits, investigators can upload single or bulk (up to 20) invoice PDFs or images. FinLance verifies the cryptographic file hash, extracts the linked transaction ID, and flags any document tampering, amount mismatch, or suspicious network links.',
  },
  {
    q: 'Does it work offline?',
    a: 'Yes. FinLance runs offline-first on a local Node.js server and browser storage so raw ledgers and customer PII stay inside your organization, with optional sync when online.',
  },
];


function FaqAccordion() {
  const [open, setOpen] = React.useState(null);
  return (
    <div className="faq-section">
      <h2>Questions about FinLance</h2>
      <p>Quick answers on how the fraud network operates.</p>
      {FAQ_ITEMS.map((item, i) => (
        <div className="faq-item" key={i}>
          <button className="faq-question" aria-expanded={open === i} onClick={() => setOpen(open === i ? null : i)}>
            <span>{item.q}</span>
            <svg
              className={`faq-chevron${open === i ? ' open' : ''}`}
              width="18" height="18" viewBox="0 0 24 24"
              fill="none" stroke="currentColor" strokeWidth="2.5"
              strokeLinecap="round" strokeLinejoin="round"
            >
              <polyline points="6 9 12 15 18 9" />
            </svg>
          </button>
          <div className={`faq-answer${open === i ? ' open' : ''}`} aria-hidden={open !== i}>
            {item.a}
          </div>
        </div>
      ))}
    </div>
  );
}

const HOME_TOOLS = [
  { href: '/ingest', title: 'Ingest & simulate', description: 'Submit a transfer or run a coordinated fraud scenario.', action: 'Open Ingest' },
  { href: '/batch', title: 'Batch processing', description: 'Import a CSV ledger and score multiple transfers at once.', action: 'Open Batch' },
  { href: '/audit', title: 'Lookup & Mint Audit', description: 'Look up a transaction or verify single and bulk Mint invoices.', action: 'Open Audit' },
];

function Home() {
  const { user } = useAuth();
  const reviewPath = ['verifier', 'dual'].includes(user?.role) ? '/risk-queue'
    : user?.isMasterAdmin ? '/admin' : '/profile';

  return (
    <div className="finlance-home">
      <header className="home-hero">
        <div>
          <h1>See where the <span>money goes.</span></h1>
          <p>Trace suspicious transfers, understand what raised the risk, and review the evidence in one place.</p>
          <div className="home-actions">
            <Link className="btn" to={user ? reviewPath : '/login'}>
              {user ? 'Open dashboard' : 'Sign in to investigate'}
            </Link>
            <Link className="btn btn-outline" to="/audit">Verify an invoice</Link>
          </div>
        </div>

        <figure className="home-network">
          <figcaption><strong>Transaction network</strong><span>Illustrative example</span></figcaption>
          <svg viewBox="0 0 440 245" role="img" aria-label="Two accounts share a device and send ₹45,000 and ₹44,000 to the same merchant.">
            <g fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M92 63 Q205 66 300 115 M92 181 Q205 178 300 127" />
              <path d="M74 81 V163" strokeDasharray="4 6" />
              <path d="m285 106 15 9-17 1m0 10 17 1-15 9" />
              <circle cx="74" cy="63" r="18" />
              <circle cx="74" cy="181" r="18" />
              <circle cx="323" cy="121" r="23" />
            </g>
            <g fill="currentColor" fontSize="15">
              <text x="74" y="34" textAnchor="middle">Account A</text>
              <text x="74" y="221" textAnchor="middle">Account B</text>
              <text x="323" y="166" textAnchor="middle">Merchant</text>
              <text x="155" y="62">₹45,000</text>
              <text x="155" y="197">₹44,000</text>
              <text x="87" y="126">Shared device</text>
            </g>
          </svg>
          <div className="home-network-summary"><strong>Shared device flagged</strong><span>2 transfers to one merchant</span></div>
        </figure>
      </header>

      <div className="home-tools">
        {HOME_TOOLS.map(({ href, title, description, action }) => (
          <Link className="card home-tool" to={href} key={href}>
            <h2>{title}</h2>
            <p className="card-text">{description}</p>
            <span>{action} <span aria-hidden="true">→</span></span>
          </Link>
        ))}
      </div>
      <FaqAccordion />
    </div>
  );
}

function AppRoutes() {
  return (
    <div className="app-container">
      <Navbar />

      <main className="container" style={{ paddingTop: '3rem', paddingBottom: '3rem' }}>
        <Suspense fallback={<div style={{ textAlign: 'center', padding: '4rem', color: 'var(--text-muted)' }}>Loading...</div>}>
        <Routes>
          <Route path="/" element={<Home />} />

          {/* Auth Routes */}
          <Route path="/login" element={<GuestOnly><Login /></GuestOnly>} />
          <Route path="/register" element={<GuestOnly><Register /></GuestOnly>} />

          {/* Protected */}
          <Route path="/profile" element={<PrivateRoute><Profile /></PrivateRoute>} />

          {/* Financial Domain Routes */}
          <Route path="/ingest" element={<CreateRecord />} />
          <Route path="/audit" element={<VerificationPage />} />
          <Route path="/audit/:hash" element={<VerificationPage />} />
          <Route path="/batch" element={<BulkUpload />} />
          <Route path="/admin" element={<AdminDashboard />} />
          <Route path="/users" element={<CustomerActivity />} />
          <Route path="/risk-queue" element={<VerifierDashboard />} />

          {/* Redirects */}
          <Route path="/create" element={<Navigate to="/ingest" replace />} />
          <Route path="/verify" element={<Navigate to="/audit" replace />} />
          <Route path="/bulk" element={<Navigate to="/batch" replace />} />
          <Route path="/anomalies" element={<Navigate to="/risk-queue" replace />} />
        </Routes>
        </Suspense>
      </main>

      <footer className="footer">
        <div className="container">
          © {new Date().getFullYear()} FinLance Protocol - Offline-First Financial Fraud Intelligence - Built by Team The Joint.
        </div>
      </footer>
    </div>
  );
}

function App() {
  return (
    <Router>
      <AuthProvider>
        <AppRoutes />
      </AuthProvider>
    </Router>
  );
}

export default App;

