import { useState, useEffect } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export default function Navbar() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [isOpen, setIsOpen] = useState(false);
  const [isDark, setIsDark] = useState(() => localStorage.getItem('theme') !== 'light');

  useEffect(() => {
    if (isDark) {
      document.documentElement.setAttribute('data-theme', 'dark');
      localStorage.setItem('theme', 'dark');
    } else {
      document.documentElement.setAttribute('data-theme', 'light');
      localStorage.setItem('theme', 'light');
    }
  }, [isDark]);

  const handleLogout = () => {
    logout();
    setIsOpen(false);
    navigate('/');
  };

  const toggleMenu = () => setIsOpen(!isOpen);

  const navLinkStyle = { fontSize: '10px', fontWeight: 700, letterSpacing: '1px' };

  return (
    <nav className="nav" aria-label="Main navigation">
      <div className="container">
        <div className="nav-content">
          <div className="nav-left">
            <Link to="/" className="logo">FINLANCE</Link>
            <div className="nav-links desktop-links">
              <Link to="/" className="nav-link" style={{ ...navLinkStyle, color: location.pathname === '/' ? 'var(--primary)' : 'var(--text)' }}>HOME</Link>
              <Link to="/ingest" className="nav-link" style={{ ...navLinkStyle, color: location.pathname === '/ingest' ? 'var(--primary)' : 'var(--text)' }}>INGEST</Link>
              <Link to="/batch" className="nav-link" style={{ ...navLinkStyle, color: location.pathname === '/batch' ? 'var(--primary)' : 'var(--text)' }}>BATCH</Link>
              <Link to="/audit" className="nav-link" style={{ ...navLinkStyle, color: location.pathname === '/audit' ? 'var(--primary)' : 'var(--text)' }}>AUDIT</Link>
              {user && (user.isMasterAdmin || ['verifier', 'dual'].includes(user.role)) && (
                <Link to="/risk-queue" className="nav-link" style={{ ...navLinkStyle, color: location.pathname === '/risk-queue' ? 'var(--primary)' : 'var(--text)' }}>RISK QUEUE</Link>
              )}
            </div>
          </div>

          <div className="nav-right" style={{ display: 'flex', alignItems: 'center', gap: '1.5rem' }}>
            <button
              onClick={() => setIsDark(!isDark)}
              className="nav-mode-label"
              aria-label="Toggle dark mode"
              aria-pressed={isDark}
              style={{ background: 'none', border: 'none', color: 'var(--text-muted)', fontSize: '10px', fontWeight: 700, letterSpacing: '1px', cursor: 'pointer', padding: '10px', lineHeight: 1 }}
            >
              {isDark ? 'DARK MODE' : 'LIGHT MODE'}
            </button>

            {user ? (
              <>
                <Link to={user.isMasterAdmin ? "/admin" : "/profile"} className="nav-link nav-username desktop-links" style={{ ...navLinkStyle, lineHeight: 1 }}>
                  {user.username.toUpperCase()}
                </Link>
                <button
                  onClick={handleLogout}
                  className="nav-logout-btn desktop-links"
                  style={{ background: 'none', border: '1px solid var(--border)', color: 'var(--text-muted)', fontSize: '10px', fontWeight: 700, letterSpacing: '1px', cursor: 'pointer', padding: '6px 10px', borderRadius: '4px', lineHeight: 1 }}
                >
                  LOGOUT
                </button>
              </>
            ) : (
              <>
                <Link to="/login" className="nav-link desktop-links" style={{ ...navLinkStyle, lineHeight: 1 }}>USER LOGIN</Link>
                <Link to="/admin" className="nav-link desktop-links" style={{ ...navLinkStyle, opacity: 0.55, lineHeight: 1 }}>MASTER LOGIN</Link>
              </>
            )}

            <button className="mobile-toggle" onClick={toggleMenu} aria-label="Toggle navigation menu" aria-expanded={isOpen} style={{ background: 'none', border: 'none', color: 'var(--text)', padding: '10px', fontSize: '10px', fontWeight: 700, letterSpacing: '1px' }}>
              {isOpen ? 'CLOSE' : 'MENU'}
            </button>
          </div>
        </div>
      </div>

      {/* Mobile Menu */}
      {isOpen && (
        <div className="mobile-menu" style={{
          display: 'flex', flexDirection: 'column',
          position: 'fixed', top: '72px', left: 0, right: 0, bottom: 0,
          background: 'var(--bg)', padding: '3rem 1.5rem', gap: '2rem', zIndex: 2000,
        }}>
          <Link to="/" onClick={toggleMenu} className="nav-link" style={{ fontSize: '1.25rem', fontWeight: 700, color: location.pathname === '/' ? 'var(--primary)' : 'var(--text)' }}>HOME</Link>
          <Link to="/ingest" onClick={toggleMenu} className="nav-link" style={{ fontSize: '1.25rem', fontWeight: 700, color: location.pathname === '/ingest' ? 'var(--primary)' : 'var(--text)' }}>INGEST</Link>
          <Link to="/batch" onClick={toggleMenu} className="nav-link" style={{ fontSize: '1.25rem', fontWeight: 700, color: location.pathname === '/batch' ? 'var(--primary)' : 'var(--text)' }}>BATCH</Link>
          <Link to="/audit" onClick={toggleMenu} className="nav-link" style={{ fontSize: '1.25rem', fontWeight: 700, color: location.pathname === '/audit' ? 'var(--primary)' : 'var(--text)' }}>AUDIT</Link>
          {user && ['verifier', 'dual'].includes(user.role) && (
            <Link to="/risk-queue" onClick={toggleMenu} className="nav-link" style={{ fontSize: '1.25rem', fontWeight: 700, color: location.pathname === '/risk-queue' ? 'var(--primary)' : 'var(--text)' }}>RISK QUEUE</Link>
          )}

          {user ? (
            <>
              <Link to={user.isMasterAdmin ? "/admin" : "/profile"} onClick={toggleMenu} className="nav-link" style={{ fontSize: '1.25rem', fontWeight: 700 }}>
                {user.isMasterAdmin ? `MASTER ADMIN (${user.username})` : `MY IDENTITY (${user.username})`}
              </Link>
              <button onClick={handleLogout} className="nav-link" style={{ fontSize: '1.25rem', fontWeight: 700, background: 'none', border: 'none', color: '#ef4444', textAlign: 'left', cursor: 'pointer', padding: 0 }}>
                LOGOUT
              </button>
            </>
          ) : (
            <>
              <Link to="/login" onClick={toggleMenu} className="nav-link" style={{ fontSize: '1.25rem', fontWeight: 700 }}>USER LOGIN</Link>
              <Link to="/admin" onClick={toggleMenu} className="nav-link" style={{ fontSize: '1.25rem', fontWeight: 700, opacity: 0.55 }}>MASTER LOGIN</Link>
            </>
          )}

          <div style={{ marginTop: 'auto', borderTop: '1px solid var(--border)', paddingTop: '2rem' }}>
            <button
              onClick={() => { setIsDark(!isDark); toggleMenu(); }}
              aria-label="Toggle dark mode"
              aria-pressed={isDark}
              style={{ background: 'none', border: 'none', color: 'var(--primary)', fontSize: '12px', fontWeight: 900, letterSpacing: '1px' }}
            >
              {isDark ? 'SWITCH TO LIGHT MODE' : 'SWITCH TO DARK MODE'}
            </button>
          </div>
        </div>
      )}
    </nav>
  );
}
