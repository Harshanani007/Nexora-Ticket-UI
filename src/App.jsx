import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BrowserQRCodeReader } from '@zxing/browser';

const AUTH_KEY = 'nexora.ticketing.auth';

function readSavedAuth() {
  try {
    const raw = sessionStorage.getItem(AUTH_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

async function apiRequest(path, auth, options = {}) {
  const headers = new Headers(options.headers || {});
  if (auth?.header) headers.set('Authorization', auth.header);
  if (options.body && !(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  const response = await fetch(path, { ...options, headers });
  const contentType = response.headers.get('content-type') || '';
  const body = contentType.includes('application/json')
    ? await response.json()
    : await response.text();
  if (!response.ok) {
    const message = typeof body === 'object' && body?.message
      ? body.message
      : `Request failed (${response.status}).`;
    throw new Error(message);
  }
  return body;
}

function formatDate(value) {
  if (!value) return '—';
  return new Date(value).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
}

function money(value) {
  return new Intl.NumberFormat('en-IN', { currency: 'INR', maximumFractionDigits: 0 }).format(Number(value || 0));
}

function StatusPill({ status }) {
  const kind = String(status || '').toLowerCase();
  return <span className={`status-pill ${kind}`}>{status || 'UNKNOWN'}</span>;
}

function LoginScreen({ onLogin }) {
  const [username, setUsername] = useState('admin');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(event) {
    event.preventEvent?.();
    event.preventDefault();
    setBusy(true);
    setError('');
    const header = `Basic ${btoa(`${username}:${password}`)}`;
    const candidate = { username, header };
    try {
      const profile = await apiRequest('/api/auth/me', candidate);
      onLogin({ ...candidate, roles: profile.roles || [] });
    } catch (err) {
      setError(err.message === 'Failed to fetch' ? 'Cannot reach the API. Start the Spring Boot backend first.' : 'Login failed. Check your username and password.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="login-page">
      <div className="login-glow glow-one" /><div className="login-glow glow-two" />
      <section className="login-card">
        <div className="brand-lockup"><div className="brand-mark">N</div><div><div className="brand-name">NEXORA <span>ENTERTAINMENT</span></div><div className="brand-subtitle">EVENT OPERATIONS</div></div></div>
        <div className="login-heading"><span className="eyebrow">UNBOUND 2K27</span><h1>Ticketing console</h1><p>Sign in to manage ticket stock or validate entry at the gate.</p></div>
        <form onSubmit={submit} className="login-form">
          <label>Username<input value={username} onChange={e => setUsername(e.target.value)} autoComplete="username" required /></label>
          <label>Password<input type="password" value={password} onChange={e => setPassword(e.target.value)} autoComplete="current-password" required /></label>
          {error && <div className="inline-error">{error}</div>}
          <button className="primary-button full-button" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'} <span>→</span></button>
        </form>
        <div className="login-footnote">Admin and gate-staff accounts are configured by the system administrator.</div>
      </section>
    </main>
  );
}

function StatCard({ label, value, hint, accent, icon }) {
  return <div className={`stat-card ${accent}`}><div className="stat-top"><span>{label}</span><b>{icon}</b></div><strong>{value}</strong><small>{hint}</small></div>;
}

function Dashboard({ dashboard, onRefresh, onExport }) {
  const d = dashboard || { eventCapacity: 1500, total: 0, unissued: 0, active: 0, redeemed: 0, cancelled: 0, duplicateScans: 0, recentScans: [] };
  const admittedPercent = d.total ? Math.round((d.redeemed / d.total) * 100) : 0;
  return (
    <div className="page-stack">
      <div className="page-heading-row"><div><span className="eyebrow">EVENT OVERVIEW</span><h1>Good to see you.</h1><p>Monitor ticket inventory and verified guest entries.</p></div><div className="heading-actions"><button className="secondary-button" onClick={onRefresh}>↻ Refresh</button><button className="primary-button" onClick={onExport}>↓ Export attendance</button></div></div>
      <div className="event-banner"><div className="event-banner-copy"><span className="event-kicker">NEXORA ENTERTAINMENT PRESENTS</span><h2>Javaji's <em>Unbound</em> 2K27</h2><p>31 December 2026 <span>•</span> Javaji Mix, Mysuru</p></div><div className="event-capacity"><span>EVENT CAPACITY</span><strong>{Number(d.eventCapacity || 1500).toLocaleString('en-IN')}</strong><small>Maximum guest capacity</small></div></div>
      <div className="stats-grid"><StatCard label="Total ticket stock" value={d.total} hint="Imported ticket inventory" accent="blue" icon="▤" /><StatCard label="Awaiting activation" value={d.unissued} hint="Not yet cleared for entry" accent="amber" icon="◷" /><StatCard label="Active tickets" value={d.active} hint="Ready to be scanned" accent="violet" icon="◇" /><StatCard label="Guests checked in" value={d.redeemed} hint={`${admittedPercent}% of imported stock redeemed`} accent="green" icon="✓" /></div>
      <div className="content-grid">
        <section className="panel progress-panel"><div className="panel-heading"><div><h2>Entry progress</h2><p>Live count of redeemed tickets</p></div><span className="live-dot">LIVE</span></div><div className="progress-numbers"><strong>{d.redeemed}</strong><span>of {d.total} tickets checked in</span></div><div className="progress-track"><div className="progress-fill" style={{ width: `${admittedPercent}%` }} /></div><div className="progress-legend"><span><i className="legend-green" /> Checked in <b>{d.redeemed}</b></span><span><i className="legend-grey" /> Not checked in <b>{Math.max(0, d.total - d.redeemed)}</b></span></div><div className="mini-stats"><div><span>Cancelled</span><b>{d.cancelled}</b></div><div><span>Duplicate attempts</span><b>{d.duplicateScans}</b></div></div></section>
        <section className="panel activity-panel"><div className="panel-heading"><div><h2>Recent gate activity</h2><p>Latest ticket validation attempts</p></div></div>{d.recentScans?.length ? <div className="activity-list">{d.recentScans.slice(0, 7).map((scan, index) => <div className="activity-row" key={`${scan.ticketNumber}-${scan.scannedAt}-${index}`}><div className={`activity-icon ${scan.result === 'ACCEPTED' ? 'ok' : 'bad'}`}>{scan.result === 'ACCEPTED' ? '✓' : '!'}</div><div className="activity-main"><strong>{scan.ticketNumber || 'Unrecognised QR'}</strong><span>{scan.gateId || 'Unknown gate'} · {scan.operatorUsername}</span></div><div className="activity-side"><StatusPill status={scan.result} /><time>{formatDate(scan.scannedAt)}</time></div></div>)}</div> : <div className="empty-state compact"><span>◉</span><strong>No scans yet</strong><p>Validated entries will appear here.</p></div>}</section>
      </div>
    </div>
  );
}

function TicketInventory({ tickets, onRefresh, onImport, onActivate, onCancel, onDelete, importing, onExport }) {
  const [file, setFile] = useState(null);
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('ALL');
  const [activationTicket, setActivationTicket] = useState('');
  const [paymentReference, setPaymentReference] = useState('');
  const [showImport, setShowImport] = useState(false);
  const [actionError, setActionError] = useState('');
  const [selected, setSelected] = useState(() => new Set());
  const [deleting, setDeleting] = useState(false);

  const filtered = tickets.filter(ticket => {
    const text = `${ticket.ticketNumber} ${ticket.ticketType} ${ticket.batchId}`.toLowerCase();
    return text.includes(query.toLowerCase()) && (status === 'ALL' || ticket.status === status);
  });

  useEffect(() => {
    const visible = new Set(filtered.filter(ticket => ticket.status === 'UNISSUED').map(ticket => ticket.ticketNumber));
    setSelected(previous => new Set([...previous].filter(ticketNumber => visible.has(ticketNumber))));
  }, [query, status, tickets]);

  const eligible = filtered.filter(ticket => ticket.status === 'UNISSUED');
  const allFilteredSelected = eligible.length > 0 && eligible.every(ticket => selected.has(ticket.ticketNumber));

  function toggleTicket(ticketNumber) {
    setSelected(previous => {
      const next = new Set(previous);
      if (next.has(ticketNumber)) next.delete(ticketNumber);
      else next.add(ticketNumber);
      return next;
    });
  }

  function toggleAllFiltered() {
    setSelected(previous => {
      const next = new Set(previous);
      if (allFilteredSelected) eligible.forEach(ticket => next.delete(ticket.ticketNumber));
      else eligible.forEach(ticket => next.add(ticket.ticketNumber));
      return next;
    });
  }

  async function deleteSelected() {
    if (!selected.size) return;
    const count = selected.size;
    if (!window.confirm(`Permanently delete ${count} selected unissued ticket${count === 1 ? '' : 's'} from the database? This cannot be undone.`)) return;
    setDeleting(true);
    setActionError('');
    try {
      await onDelete([...selected]);
      setSelected(new Set());
    } catch (err) {
      setActionError(err.message);
    } finally {
      setDeleting(false);
    }
  }

  async function importSubmit(event) {
    event.preventDefault();
    if (!file) return;
    setActionError('');
    try {
      await onImport(file);
      setFile(null);
      setShowImport(false);
    } catch (err) {
      setActionError(err.message);
    }
  }

  async function activateSubmit(event) {
    event.preventDefault();
    try {
      await onActivate(activationTicket, paymentReference);
      setActivationTicket('');
      setPaymentReference('');
    } catch (err) {
      setActionError(err.message);
    }
  }

  return (
    <div className="page-stack">
      <div className="page-heading-row"><div><span className="eyebrow">INVENTORY CONTROL</span><h1>Ticket stock</h1><p>Import the secure manifest, confirm sales and activate tickets.</p></div><div className="heading-actions"><button className="secondary-button" onClick={onRefresh}>↻ Refresh</button><button className="secondary-button" onClick={onExport}>↓ Report</button><button className="primary-button" onClick={() => setShowImport(v => !v)}>＋ Import batch</button></div></div>
      {showImport && <section className="panel import-panel"><div className="panel-heading"><div><h2>Import pre-generated batch</h2><p>Upload the Nexora CSV manifest. QR verifier hashes are imported; raw QR tokens are never required.</p></div><button className="quiet-button" onClick={() => setShowImport(false)}>✕</button></div><form className="import-form" onSubmit={importSubmit}><input type="file" accept=".csv,text/csv" onChange={e => setFile(e.target.files?.[0] || null)} required /><button className="primary-button" disabled={!file || importing}>{importing ? 'Importing…' : 'Import CSV manifest'}</button></form><div className="notice-line">Imported tickets remain <b>UNISSUED</b>. Activate a ticket only after the counter has confirmed payment.</div></section>}
      {activationTicket && <section className="panel activate-panel"><div className="panel-heading"><div><h2>Activate {activationTicket}</h2><p>Confirm that payment has been received before activation.</p></div><button className="quiet-button" onClick={() => setActivationTicket('')}>✕</button></div><form className="activation-form" onSubmit={activateSubmit}><label>Payment reference / counter note<input value={paymentReference} onChange={e => setPaymentReference(e.target.value)} placeholder="e.g. CASH-COUNTER-01 or UPI reference" /></label><button className="primary-button">Confirm payment & activate</button></form></section>}
      {actionError && <div className="inline-error wide-error">{actionError}</div>}
      <section className="panel inventory-panel">
        <div className="inventory-toolbar"><div><h2>All tickets <span className="count-chip">{filtered.length}</span></h2><p>Only unissued tickets can be deleted. Select all applies to matching unissued tickets.</p></div><div className="inventory-toolbar-actions"><div className="filter-tools"><input className="search-input" value={query} onChange={e => setQuery(e.target.value)} placeholder="Search ticket / batch…" /><select value={status} onChange={e => setStatus(e.target.value)}><option value="ALL">All statuses</option><option value="UNISSUED">Unissued</option><option value="ACTIVE">Active</option><option value="REDEEMED">Redeemed</option><option value="CANCELLED">Cancelled</option></select></div><button className="small-danger delete-selected-button" disabled={!selected.size || deleting} onClick={deleteSelected}>{deleting ? 'Deleting…' : `Delete selected (${selected.size})`}</button></div></div>
        <div className="table-wrap"><table><thead><tr><th className="selection-column"><input type="checkbox" aria-label="Select all matching unissued tickets" checked={allFilteredSelected} disabled={!eligible.length || deleting} onChange={toggleAllFiltered} /></th><th>Ticket number</th><th>Type</th><th>Face value</th><th>Status</th><th>Payment reference</th><th>Entry / action</th></tr></thead><tbody>
          {filtered.map(ticket => <tr key={ticket.ticketNumber} className={selected.has(ticket.ticketNumber) ? 'selected-row' : ''}><td className="selection-column"><input type="checkbox" aria-label={`Select ${ticket.ticketNumber}`} checked={selected.has(ticket.ticketNumber) && ticket.status === 'UNISSUED'} disabled={ticket.status !== 'UNISSUED' || deleting} onChange={() => toggleTicket(ticket.ticketNumber)} /></td><td><strong className="mono">{ticket.ticketNumber}</strong><small>{ticket.batchId}</small></td><td>{ticket.ticketType}</td><td>{money(ticket.faceValueInr)}</td><td><StatusPill status={ticket.status} /></td><td>{ticket.paymentReference || '—'}</td><td>{ticket.status === 'UNISSUED' ? <button className="small-primary" onClick={() => { setActivationTicket(ticket.ticketNumber); setActionError(''); }}>Activate</button> : ticket.status === 'ACTIVE' ? <button className="small-danger" onClick={() => onCancel(ticket.ticketNumber)}>Cancel</button> : <span className="muted">{ticket.status === 'REDEEMED' ? `Scanned ${formatDate(ticket.redeemedAt)}` : '—'}</span>}</td></tr>)}
          {!filtered.length && <tr><td colSpan="7"><div className="empty-state compact"><strong>No matching tickets</strong><p>Import a batch or change the filters.</p></div></td></tr>}
        </tbody></table></div>
      </section>
    </div>
  );
}

function Scanner({ auth, onScanComplete }) {
  const videoRef = useRef(null);
  const controlsRef = useRef(null);
  const alreadyScannedRef = useRef(false);
  const [gateId, setGateId] = useState('GATE-01');
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [manualPayload, setManualPayload] = useState('');
  const [ticketNumber, setTicketNumber] = useState('');
  const [backupCode, setBackupCode] = useState('');
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);

  const validatePayload = useCallback(async payload => {
    setBusy(true);
    try {
      const response = await apiRequest('/api/scanner/scan', auth, { method: 'POST', body: JSON.stringify({ qrPayload: payload, gateId }) });
      setResult(response);
      onScanComplete?.();
    } catch (err) {
      setResult({ valid: false, code: 'API_ERROR', message: err.message });
    } finally { setBusy(false); }
  }, [auth, gateId, onScanComplete]);

  useEffect(() => {
    let disposed = false;
    async function startReader() {
      if (!cameraActive || !videoRef.current) return;
      setCameraError('');
      alreadyScannedRef.current = false;
      try {
        const reader = new BrowserQRCodeReader();
        const controls = await reader.decodeFromConstraints({ audio: false, video: { facingMode: { ideal: 'environment' } } }, videoRef.current, (decoded) => {
          if (decoded && !alreadyScannedRef.current) { alreadyScannedRef.current = true; controlsRef.current?.stop(); setCameraActive(false); setManualPayload(decoded.getText()); validatePayload(decoded.getText()); }
        });
        if (disposed) controls.stop(); else controlsRef.current = controls;
      } catch (error) { setCameraActive(false); setCameraError(error?.message || 'Unable to start the camera. Check browser permissions and HTTPS.'); }
    }
    startReader();
    return () => { disposed = true; controlsRef.current?.stop(); controlsRef.current = null; };
  }, [cameraActive, validatePayload]);

  async function submitManual(event) { event.preventDefault(); if (!manualPayload.trim()) return; await validatePayload(manualPayload.trim()); }
  async function submitBackup(event) {
    event.preventDefault(); setBusy(true);
    try { const response = await apiRequest('/api/scanner/recover', auth, { method: 'POST', body: JSON.stringify({ ticketNumber, backupCode, gateId }) }); setResult(response); onScanComplete?.(); if (response.valid) { setTicketNumber(''); setBackupCode(''); } }
    catch (err) { setResult({ valid: false, code: 'API_ERROR', message: err.message }); }
    finally { setBusy(false); }
  }

  const isSuccess = result?.valid === true;
  return (
    <div className="page-stack scanner-page"><div className="page-heading-row"><div><span className="eyebrow">GATE OPERATIONS</span><h1>Ticket scanner</h1><p>Scan each guest's unique QR code once. All gates share the same ticket database.</p></div><div className="gate-selector"><label>Gate ID<input value={gateId} onChange={e => setGateId(e.target.value)} maxLength={64} /></label></div></div>
      <div className="scanner-grid"><section className="panel camera-panel"><div className="panel-heading"><div><h2>QR code scanner</h2><p>Use the rear camera on your phone for best results.</p></div><span className="camera-status"><i className={cameraActive ? 'pulse-dot' : ''} />{cameraActive ? 'CAMERA ON' : 'CAMERA OFF'}</span></div><div className={`video-shell ${cameraActive ? 'is-active' : ''}`}><video ref={videoRef} muted playsInline />{!cameraActive && <div className="camera-placeholder"><div className="scan-frame"><span /><span /><span /><span /></div><strong>Camera is ready</strong><p>Start scanning and point the camera at the ticket QR.</p></div>}</div>{cameraError && <div className="inline-error">{cameraError} Camera access generally requires localhost or HTTPS.</div>}<div className="camera-actions"><button className="primary-button" disabled={cameraActive || busy} onClick={() => { setResult(null); setCameraActive(true); }}>▣ Start camera</button><button className="secondary-button" disabled={!cameraActive} onClick={() => setCameraActive(false)}>Stop camera</button></div><form className="manual-qr-form" onSubmit={submitManual}><label>Manual QR payload<textarea value={manualPayload} onChange={e => setManualPayload(e.target.value)} rows="2" /></label><button className="secondary-button" disabled={busy || !manualPayload.trim()}>Validate payload</button></form></section>
      <section className="panel result-panel"><div className="panel-heading"><div><h2>Scan result</h2><p>Entry decision from the central API</p></div></div>{!result ? <div className="empty-result"><div className="empty-result-icon">⌁</div><strong>Waiting for a scan</strong><p>The validation result will appear here.</p></div> : <div className={`scan-result ${isSuccess ? 'success' : 'failure'}`}><div className="result-symbol">{isSuccess ? '✓' : '!'}</div><span className="result-code">{result.code}</span><h3>{isSuccess ? 'Entry approved' : result.code === 'DUPLICATE' ? 'Ticket already used' : 'Entry not approved'}</h3><p>{result.message}</p>{result.ticketNumber && <div className="result-details"><div><span>Ticket number</span><b className="mono">{result.ticketNumber}</b></div><div><span>Ticket type</span><b>{result.ticketType || '—'}</b></div><div><span>Ticket status</span><b>{result.status || '—'}</b></div>{result.redeemedAt && <div><span>First redemption</span><b>{formatDate(result.redeemedAt)}</b></div>}</div>}<button className="secondary-button full-button" onClick={() => { setResult(null); setManualPayload(''); setCameraActive(true); }}>Ready for next ticket · Start scanner</button></div>}</section></div>
      <section className="panel backup-panel"><div className="panel-heading"><div><h2>Damaged QR recovery</h2><p>Use only when the printed QR cannot be scanned.</p></div></div><form className="backup-form" onSubmit={submitBackup}><label>Ticket serial number<input value={ticketNumber} onChange={e => setTicketNumber(e.target.value.toUpperCase())} required /></label><label>Printed backup code<input value={backupCode} onChange={e => setBackupCode(e.target.value.toUpperCase())} required /></label><button className="primary-button" disabled={busy || !ticketNumber.trim() || !backupCode.trim()}>Verify & redeem ticket</button></form></section>
    </div>
  );
}

export default function App() {
  const [auth, setAuth] = useState(readSavedAuth);
  const [view, setView] = useState('dashboard');
  const [dashboard, setDashboard] = useState(null);
  const [tickets, setTickets] = useState([]);
  const [loading, setLoading] = useState(false);
  const [importing, setImporting] = useState(false);
  const [toast, setToast] = useState('');
  const isAdmin = auth?.roles?.includes('ROLE_ADMIN');

  const loadDashboard = useCallback(async () => { if (!auth || !auth.roles?.includes('ROLE_ADMIN')) return; const data = await apiRequest('/api/admin/dashboard', auth); setDashboard(data); }, [auth]);
  const loadTickets = useCallback(async () => { if (!auth || !auth.roles?.includes('ROLE_ADMIN')) return; setLoading(true); try { setTickets(await apiRequest('/api/admin/tickets', auth)); } finally { setLoading(false); } }, [auth]);
  const refreshAll = useCallback(async () => { if (!isAdmin) return; try { await Promise.all([loadDashboard(), loadTickets()]); } catch (err) { setToast(err.message); } }, [isAdmin, loadDashboard, loadTickets]);

  useEffect(() => { if (auth) { sessionStorage.setItem(AUTH_KEY, JSON.stringify(auth)); setView(auth.roles?.includes('ROLE_ADMIN') ? 'dashboard' : 'scanner'); } else sessionStorage.removeItem(AUTH_KEY); }, [auth]);
  useEffect(() => { if (auth && isAdmin) refreshAll(); }, [auth, isAdmin, refreshAll]);
  useEffect(() => { if (!auth || !isAdmin || view !== 'dashboard') return undefined; const timer = window.setInterval(() => loadDashboard().catch(() => {}), 8000); return () => window.clearInterval(timer); }, [auth, isAdmin, view, loadDashboard]);
  useEffect(() => { if (!toast) return undefined; const timer = window.setTimeout(() => setToast(''), 4500); return () => window.clearTimeout(timer); }, [toast]);

  async function importBatch(file) { setImporting(true); try { const form = new FormData(); form.append('file', file); const result = await apiRequest('/api/admin/batches/import', auth, { method: 'POST', body: form }); setToast(`${result.message} Added ${result.inserted}; already imported ${result.alreadyImported}.`); await refreshAll(); return result; } catch (err) { setToast(err.message); throw err; } finally { setImporting(false); } }
  async function activateTicket(ticketNumber, paymentReference) { await apiRequest(`/api/admin/tickets/${encodeURIComponent(ticketNumber)}/activate`, auth, { method: 'POST', body: JSON.stringify({ paymentReference }) }); setToast(`${ticketNumber} activated. Entry is now valid.`); await refreshAll(); }
  async function cancelTicket(ticketNumber) { if (!window.confirm(`Cancel ${ticketNumber}? It will no longer be accepted at the gate.`)) return; try { await apiRequest(`/api/admin/tickets/${encodeURIComponent(ticketNumber)}/cancel`, auth, { method: 'POST' }); setToast(`${ticketNumber} cancelled.`); await refreshAll(); } catch (err) { setToast(err.message); } }
  async function deleteTickets(ticketNumbers) { const result = await apiRequest('/api/admin/tickets', auth, { method: 'DELETE', body: JSON.stringify({ ticketNumbers }) }); setToast(`Deleted ${result.deleted} ticket${result.deleted === 1 ? '' : 's'} permanently.`); await refreshAll(); }
  async function exportReport() { try { const response = await fetch('/api/admin/reports/attendance.csv', { headers: { Authorization: auth.header } }); if (!response.ok) throw new Error('Could not download the attendance report.'); const blob = await response.blob(); const url = URL.createObjectURL(blob); const link = document.createElement('a'); link.href = url; link.download = 'nexora-attendance-report.csv'; link.click(); URL.revokeObjectURL(url); } catch (err) { setToast(err.message); } }

  const pageTitle = useMemo(() => ({ dashboard: 'Overview', tickets: 'Ticket stock', scanner: 'Gate scanner' }[view] || 'Nexora'), [view]);
  if (!auth) return <LoginScreen onLogin={setAuth} />;

  return (
    <div className="app-shell">
      <aside className="sidebar"><div className="brand-lockup sidebar-brand"><div className="brand-mark">N</div><div><div className="brand-name">NEXORA</div><div className="brand-subtitle">EVENT OPERATIONS</div></div></div><div className="sidebar-event"><span>ACTIVE EVENT</span><strong>UNBOUND 2K27</strong><small>31 DEC · JAVAJI MIX</small></div><nav className="side-nav">{isAdmin && <><button className={view === 'dashboard' ? 'selected' : ''} onClick={() => setView('dashboard')}><span>▦</span> Overview</button><button className={view === 'tickets' ? 'selected' : ''} onClick={() => setView('tickets')}><span>▤</span> Ticket stock</button></>}<button className={view === 'scanner' ? 'selected' : ''} onClick={() => setView('scanner')}><span>▣</span> Gate scanner</button></nav><div className="sidebar-bottom"><div className="user-chip"><div className="avatar">{auth.username.slice(0, 1).toUpperCase()}</div><div><strong>{auth.username}</strong><small>{isAdmin ? 'Administrator' : 'Gate staff'}</small></div></div><button className="logout-button" onClick={() => setAuth(null)}>↪ Sign out</button></div></aside>
      <main className="main-content"><header className="topbar"><div className="mobile-brand">NEXORA <span>OPERATIONS</span></div><div className="breadcrumb">Event operations <span>/</span> <b>{pageTitle}</b></div><div className="topbar-right"><span className="secure-tag">● SECURE SESSION</span><div className="top-avatar">{auth.username.slice(0, 1).toUpperCase()}</div></div></header><div className="content-area">{view === 'dashboard' && isAdmin && <Dashboard dashboard={dashboard} onRefresh={() => refreshAll()} onExport={exportReport} />}{view === 'tickets' && isAdmin && <TicketInventory tickets={tickets} onRefresh={loadTickets} onImport={importBatch} onActivate={activateTicket} onCancel={cancelTicket} onDelete={deleteTickets} importing={importing} onExport={exportReport} />}{view === 'scanner' && <Scanner auth={auth} onScanComplete={isAdmin ? loadDashboard : undefined} />}{loading && view === 'tickets' && <div className="loading-bar">Refreshing ticket inventory…</div>}</div></main>
      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}
