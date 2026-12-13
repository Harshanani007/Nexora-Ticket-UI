import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BrowserQRCodeReader } from '@zxing/browser';

const AUTH_KEY = 'nexora.ticketing.auth';
const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/+$/, '');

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
  const response = await fetch(`${API_BASE_URL}${path}`, { ...options, headers });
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
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 0, maximumFractionDigits: 2 }).format(Number(value || 0));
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
      <div className="login-glow glow-one" />
      <div className="login-glow glow-two" />
      <section className="login-card">
        <div className="brand-lockup">
          <div className="brand-mark">N</div>
          <div>
            <div className="brand-name">NEXORA <span>ENTERTAINMENT</span></div>
            <div className="brand-subtitle">EVENT OPERATIONS</div>
          </div>
        </div>
        <div className="login-heading">
          <span className="eyebrow">UNBOUND 2K27</span>
          <h1>Ticketing console</h1>
          <p>Sign in to manage ticket stock or validate entry at the gate.</p>
        </div>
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

function Dashboard({ dashboard, onRefresh, onExport }) {
  const d = dashboard || { eventCapacity: 1500, total: 0, unissued: 0, active: 0, redeemed: 0, cancelled: 0, duplicateScans: 0, recentScans: [] };
  const admittedPercent = d.total ? Math.round((d.redeemed / d.total) * 100) : 0;
  return (
    <div className="page-stack">
      <div className="page-heading-row">
        <div>
          <span className="eyebrow">EVENT OVERVIEW</span>
          <h1>Good to see you.</h1>
          <p>Monitor ticket inventory and verified guest entries.</p>
        </div>
        <div className="heading-actions">
          <button className="secondary-button" onClick={onRefresh}>↻ Refresh</button>
          <button className="primary-button" onClick={onExport}>↓ Export attendance</button>
        </div>
      </div>

      <div className="event-banner">
        <div className="event-banner-copy">
          <span className="event-kicker">NEXORA ENTERTAINMENT PRESENTS</span>
          <h2>Javaji's <em>Unbound</em> 2K27</h2>
          <p>31 December 2026 <span>•</span> Javaji Mix, Mysuru</p>
        </div>
        <div className="event-capacity">
          <span>EVENT CAPACITY</span>
          <strong>{Number(d.eventCapacity || 1500).toLocaleString('en-IN')}</strong>
          <small>Maximum guest capacity</small>
        </div>
      </div>

      <div className="stats-grid">
        <StatCard label="Total ticket stock" value={d.total} hint="Imported ticket inventory" accent="blue" icon="▤" />
        <StatCard label="Awaiting activation" value={d.unissued} hint="Not yet cleared for entry" accent="amber" icon="◷" />
        <StatCard label="Active tickets" value={d.active} hint="Ready to be scanned" accent="violet" icon="◇" />
        <StatCard label="Guests checked in" value={d.redeemed} hint={`${admittedPercent}% of imported stock redeemed`} accent="green" icon="✓" />
      </div>

      <div className="content-grid">
        <section className="panel progress-panel">
          <div className="panel-heading"><div><h2>Entry progress</h2><p>Live count of redeemed tickets</p></div><span className="live-dot">LIVE</span></div>
          <div className="progress-numbers"><strong>{d.redeemed}</strong><span>of {d.total} tickets checked in</span></div>
          <div className="progress-track"><div className="progress-fill" style={{ width: `${admittedPercent}%` }} /></div>
          <div className="progress-legend"><span><i className="legend-green" /> Checked in <b>{d.redeemed}</b></span><span><i className="legend-grey" /> Not checked in <b>{Math.max(0, d.total - d.redeemed)}</b></span></div>
          <div className="mini-stats"><div><span>Cancelled</span><b>{d.cancelled}</b></div><div><span>Duplicate attempts</span><b>{d.duplicateScans}</b></div></div>
        </section>
        <section className="panel activity-panel">
          <div className="panel-heading"><div><h2>Recent gate activity</h2><p>Latest ticket validation attempts</p></div></div>
          {d.recentScans?.length ? (
            <div className="activity-list">
              {d.recentScans.slice(0, 7).map((scan, index) => (
                <div className="activity-row" key={`${scan.ticketNumber}-${scan.scannedAt}-${index}`}>
                  <div className={`activity-icon ${scan.result === 'ACCEPTED' ? 'ok' : 'bad'}`}>{scan.result === 'ACCEPTED' ? '✓' : '!'}</div>
                  <div className="activity-main"><strong>{scan.ticketNumber || 'Unrecognised QR'}</strong><span>{scan.gateId || 'Unknown gate'} · {scan.operatorUsername}</span></div>
                  <div className="activity-side"><StatusPill status={scan.result} /><time>{formatDate(scan.scannedAt)}</time></div>
                </div>
              ))}
            </div>
          ) : <div className="empty-state compact"><span>◉</span><strong>No scans yet</strong><p>Validated entries will appear here.</p></div>}
        </section>
      </div>
    </div>
  );
}

function StatCard({ label, value, hint, accent, icon }) {
  return <div className={`stat-card ${accent}`}><div className="stat-top"><span>{label}</span><b>{icon}</b></div><strong>{value}</strong><small>{hint}</small></div>;
}

function TicketInventory({ tickets, onRefresh, onImport, onActivate, onCancel, onDelete, onPriceChange, canDelete, importing, onExport }) {
  const [file, setFile] = useState(null);
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('ALL');
  const [activationTicket, setActivationTicket] = useState('');
  const [priceTicket, setPriceTicket] = useState(null);
  const [sellingPrice, setSellingPrice] = useState('');
  const [priceReason, setPriceReason] = useState('');
  const [savingPrice, setSavingPrice] = useState(false);
  const [paymentReference, setPaymentReference] = useState('');
  const [showImport, setShowImport] = useState(false);
  const [actionError, setActionError] = useState('');
  const [selected, setSelected] = useState(() => new Set());
  const [deleting, setDeleting] = useState(false);
  const selectAllRef = useRef(null);

  const filtered = tickets.filter(ticket => {
    const text = `${ticket.ticketNumber} ${ticket.ticketType} ${ticket.batchId}`.toLowerCase();
    return text.includes(query.toLowerCase()) && (status === 'ALL' || ticket.status === status);
  });

  const eligible = canDelete ? filtered.filter(ticket => ['UNISSUED', 'REDEEMED', 'CANCELLED'].includes(ticket.status)) : [];
  const selectedTickets = eligible.filter(ticket => selected.has(ticket.ticketNumber));
  const allSelected = eligible.length > 0 && selectedTickets.length === eligible.length;

  useEffect(() => {
    const allowed = new Set(tickets.filter(ticket => ['UNISSUED', 'REDEEMED', 'CANCELLED'].includes(ticket.status)
      && (status === 'ALL' || ticket.status === status)
      && `${ticket.ticketNumber} ${ticket.ticketType} ${ticket.batchId}`.toLowerCase().includes(query.toLowerCase()))
      .map(ticket => ticket.ticketNumber));
    setSelected(previous => new Set(canDelete ? [...previous].filter(number => allowed.has(number)) : []));
  }, [query, status, tickets, canDelete]);

  useEffect(() => {
    if (selectAllRef.current) selectAllRef.current.indeterminate = selectedTickets.length > 0 && !allSelected;
  }, [selectedTickets.length, allSelected]);

  function toggleTicket(number) {
    if (!canDelete || deleting) return;
    setSelected(previous => {
      const next = new Set(previous);
      if (next.has(number)) next.delete(number); else next.add(number);
      return next;
    });
  }

  function toggleAll() {
    if (!canDelete || deleting) return;
    setSelected(allSelected ? new Set() : new Set(eligible.map(ticket => ticket.ticketNumber)));
  }

  async function deleteSelected() {
    if (!canDelete || deleting || !selectedTickets.length) return;
    const count = selectedTickets.length;
    const redeemedCount = selectedTickets.filter(ticket => ticket.status === 'REDEEMED').length;
    const answer = window.prompt(`Permanently delete ${count} selected ticket(s), including ${redeemedCount} redeemed ticket(s)? This removes inventory and attendance records from reports and may permit re-import. Export a report first. Type DELETE to confirm.`);
    if (answer !== 'DELETE') return;
    setDeleting(true);
    setActionError('');
    try {
      await onDelete(selectedTickets.map(ticket => ticket.ticketNumber));
      setSelected(new Set());
    } catch (err) {
      setActionError(err.message);
    } finally { setDeleting(false); }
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

  function openPrice(ticket) {
    setActivationTicket('');
    setPriceTicket(ticket);
    setSellingPrice(String(ticket.sellingPriceInr ?? ticket.faceValueInr));
    setPriceReason('');
    setActionError('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function priceSubmit(event) {
    event.preventDefault();
    if (!priceTicket || savingPrice) return;
    setActionError('');
    if (!/^\d+(\.\d{1,2})?$/.test(sellingPrice.trim()) || !priceReason.trim()) {
      setActionError('Enter a valid non-negative price and a reason.');
      return;
    }
    setSavingPrice(true);
    try {
      await onPriceChange(priceTicket.ticketNumber, sellingPrice.trim(), priceReason.trim());
      setPriceTicket(null);
    } catch (err) { setActionError(err.message); }
    finally { setSavingPrice(false); }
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
      <div className="page-heading-row">
        <div><span className="eyebrow">INVENTORY CONTROL</span><h1>Ticket stock</h1><p>Import the secure manifest, confirm sales and activate tickets.</p></div>
        <div className="heading-actions">
          <button className="secondary-button" onClick={onRefresh}>↻ Refresh</button>
          <button className="secondary-button" onClick={onExport}>↓ Report</button>
          <button className="primary-button" onClick={() => setShowImport(v => !v)}>＋ Import batch</button>
        </div>
      </div>

      {showImport && <section className="panel import-panel"><div className="panel-heading"><div><h2>Import pre-generated batch</h2><p>Upload a Nexora CSV batch manifest. QR verifier hashes are imported; raw QR tokens are never required.</p></div><button className="quiet-button" onClick={() => setShowImport(false)}>✕</button></div>
        <form className="import-form" onSubmit={importSubmit}><input type="file" accept=".csv,text/csv" onChange={e => setFile(e.target.files?.[0] || null)} required /><button className="primary-button" disabled={!file || importing}>{importing ? 'Importing…' : 'Import CSV manifest'}</button></form>
        <div className="notice-line">Imported tickets remain <b>UNISSUED</b>. Activate a ticket only after the counter has confirmed payment.</div>
      </section>}

      {priceTicket && <section className="panel activate-panel price-editor"><div className="panel-heading"><div><h2>Edit selling price</h2><p className="mono">{priceTicket.ticketNumber}</p></div><button className="quiet-button" disabled={savingPrice} onClick={() => setPriceTicket(null)}>✕</button></div>
        <div className="price-summary"><div><small>Original price</small><strong>{money(priceTicket.faceValueInr)}</strong></div><div><small>New selling price</small><strong>{sellingPrice.trim() !== '' && Number.isFinite(Number(sellingPrice)) ? money(Number(sellingPrice)) : '—'}</strong></div><div><small>Discount / adjustment</small><strong>{sellingPrice.trim() !== '' && Number.isFinite(Number(sellingPrice)) ? money(Number(priceTicket.faceValueInr) - Number(sellingPrice)) : '—'}</strong></div></div>
        <form className="activation-form price-form" onSubmit={priceSubmit}><label>Selling price (INR)<input type="number" min="0" max="9999999999.99" step="0.01" value={sellingPrice} onChange={e => setSellingPrice(e.target.value)} required disabled={savingPrice} /></label><label>Reason / discount note<input value={priceReason} onChange={e => setPriceReason(e.target.value)} placeholder="e.g. ₹100 promotional discount" maxLength={200} required disabled={savingPrice} /></label><button type="submit" className="primary-button" disabled={savingPrice}>{savingPrice ? 'Saving…' : 'Save price'}</button></form>
        <div className="notice-line">Price is per guest QR record. For a couple, adjust both guest records to reach the intended total. Original price and QR credentials are preserved. Price locks after activation.</div>
      </section>}

      {activationTicket && <section className="panel activate-panel"><div className="panel-heading"><div><h2>Activate {activationTicket}</h2><p>Confirm payment of <b>{money(tickets.find(t => t.ticketNumber === activationTicket)?.sellingPriceInr ?? tickets.find(t => t.ticketNumber === activationTicket)?.faceValueInr ?? 0)}</b> before activation.</p></div><button className="quiet-button" onClick={() => setActivationTicket('')}>✕</button></div>
        <form className="activation-form" onSubmit={activateSubmit}><label>Payment reference / counter note<input value={paymentReference} onChange={e => setPaymentReference(e.target.value)} placeholder="e.g. CASH-COUNTER-01 or UPI reference" /></label><button className="primary-button">Confirm payment & activate</button></form>
      </section>}
      {actionError && <div className="inline-error wide-error">{actionError}</div>}

      <section className="panel inventory-panel">
        <div className="inventory-toolbar"><div><h2>All tickets <span className="count-chip">{filtered.length}</span></h2><p>Serial number is a lookup reference, not proof of validity.</p></div><div className="filter-tools"><input className="search-input" value={query} onChange={e => setQuery(e.target.value)} placeholder="Search ticket / batch…" /><select value={status} onChange={e => setStatus(e.target.value)}><option value="ALL">All statuses</option><option value="UNISSUED">Unissued</option><option value="ACTIVE">Active</option><option value="REDEEMED">Redeemed</option><option value="CANCELLED">Cancelled</option></select></div></div>
        {canDelete && <div className="super-delete-toolbar">
          <div className="super-delete-copy"><span className="super-role-tag">SUPER ADMIN</span><div><strong>Inventory maintenance</strong><small>{selectedTickets.length} selected · {eligible.length} eligible. Cancel active tickets first.</small></div></div>
          <div className="super-delete-actions"><button className="secondary-button" disabled={!eligible.length || deleting} onClick={toggleAll}>{allSelected ? 'Clear selection' : 'Select all matching'}</button><button className="delete-selected-button" disabled={!selectedTickets.length || deleting} onClick={deleteSelected}>{deleting ? 'Deleting…' : `Delete selected (${selectedTickets.length})`}</button></div>
        </div>}
        <div className="table-wrap"><table><thead><tr>{canDelete && <th className="selection-column"><input ref={selectAllRef} type="checkbox" aria-label="Select all eligible matching tickets" checked={allSelected} disabled={!eligible.length || deleting} onChange={toggleAll} /></th>}<th>Ticket number</th><th>Type</th><th>Price / selling price</th><th>Status</th><th>Payment reference</th><th>Entry / action</th></tr></thead><tbody>
          {filtered.map(ticket => <tr key={ticket.ticketNumber} className={canDelete && selected.has(ticket.ticketNumber) && ticket.status !== 'ACTIVE' ? 'selected-row' : ''}>{canDelete && <td className="selection-column"><input type="checkbox" aria-label={`Select ${ticket.ticketNumber}`} checked={selected.has(ticket.ticketNumber) && ticket.status !== 'ACTIVE'} disabled={ticket.status === 'ACTIVE' || deleting} onChange={() => toggleTicket(ticket.ticketNumber)} /></td>}<td><strong className="mono">{ticket.ticketNumber}</strong><small>{ticket.batchId}</small></td><td>{ticket.ticketType}</td><td><strong>{money(ticket.sellingPriceInr ?? ticket.faceValueInr)}</strong>{Number(ticket.sellingPriceInr ?? ticket.faceValueInr) !== Number(ticket.faceValueInr) && <small>Original: {money(ticket.faceValueInr)}<br />{Number(ticket.sellingPriceInr) < Number(ticket.faceValueInr) ? 'Discount: ' + money(Number(ticket.faceValueInr) - Number(ticket.sellingPriceInr)) : 'Price adjusted'}</small>}{ticket.priceChangeReason && <small title={ticket.priceChangeReason}>{ticket.priceChangeReason}</small>}{ticket.status === 'UNISSUED' && <button className="price-edit-button" onClick={() => openPrice(ticket)}>Edit price</button>}</td><td><StatusPill status={ticket.status} /></td><td>{ticket.paymentReference || '—'}</td><td>{ticket.status === 'UNISSUED' ? <button className="small-primary" onClick={() => { setPriceTicket(null); setActivationTicket(ticket.ticketNumber); setActionError(''); }}>Activate</button> : ticket.status === 'ACTIVE' ? <button className="small-danger" onClick={() => onCancel(ticket.ticketNumber)}>Cancel</button> : <span className="muted">{ticket.status === 'REDEEMED' ? `Scanned ${formatDate(ticket.redeemedAt)}` : '—'}</span>}</td></tr>)}
          {!filtered.length && <tr><td colSpan={canDelete ? 7 : 6}><div className="empty-state compact"><strong>No matching tickets</strong><p>Import a batch or change the filters.</p></div></td></tr>}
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
      const response = await apiRequest('/api/scanner/scan', auth, {
        method: 'POST',
        body: JSON.stringify({ qrPayload: payload, gateId })
      });
      setResult(response);
      onScanComplete?.();
    } catch (err) {
      setResult({ valid: false, code: 'API_ERROR', message: err.message });
    } finally {
      setBusy(false);
    }
  }, [auth, gateId, onScanComplete]);

  useEffect(() => {
    let disposed = false;
    async function startReader() {
      if (!cameraActive || !videoRef.current) return;
      setCameraError('');
      alreadyScannedRef.current = false;
      try {
        const reader = new BrowserQRCodeReader();
        const controls = await reader.decodeFromConstraints(
          { audio: false, video: { facingMode: { ideal: 'environment' } } },
          videoRef.current,
          (decoded, _error) => {
            if (decoded && !alreadyScannedRef.current) {
              alreadyScannedRef.current = true;
              controlsRef.current?.stop();
              setCameraActive(false);
              setManualPayload(decoded.getText());
              validatePayload(decoded.getText());
            }
          }
        );
        if (disposed) controls.stop();
        else controlsRef.current = controls;
      } catch (error) {
        setCameraActive(false);
        setCameraError(error?.message || 'Unable to start the camera. Check browser permissions and HTTPS.');
      }
    }
    startReader();
    return () => {
      disposed = true;
      controlsRef.current?.stop();
      controlsRef.current = null;
    };
  }, [cameraActive, validatePayload]);

  async function submitManual(event) {
    event.preventDefault();
    if (!manualPayload.trim()) return;
    await validatePayload(manualPayload.trim());
  }

  async function submitBackup(event) {
    event.preventDefault();
    setBusy(true);
    try {
      const response = await apiRequest('/api/scanner/recover', auth, {
        method: 'POST',
        body: JSON.stringify({ ticketNumber, backupCode, gateId })
      });
      setResult(response);
      onScanComplete?.();
      if (response.valid) { setTicketNumber(''); setBackupCode(''); }
    } catch (err) {
      setResult({ valid: false, code: 'API_ERROR', message: err.message });
    } finally {
      setBusy(false);
    }
  }

  const isSuccess = result?.valid === true;
  return (
    <div className="page-stack scanner-page">
      <div className="page-heading-row"><div><span className="eyebrow">GATE OPERATIONS</span><h1>Ticket scanner</h1><p>Scan each guest's unique QR code once. All gates share the same ticket database.</p></div><div className="gate-selector"><label>Gate ID<input value={gateId} onChange={e => setGateId(e.target.value)} maxLength={64} /></label></div></div>
      <div className="scanner-grid">
        <section className="panel camera-panel">
          <div className="panel-heading"><div><h2>QR code scanner</h2><p>Use the rear camera on your phone for best results.</p></div><span className="camera-status"><i className={cameraActive ? 'pulse-dot' : ''} />{cameraActive ? 'CAMERA ON' : 'CAMERA OFF'}</span></div>
          <div className={`video-shell ${cameraActive ? 'is-active' : ''}`}>
            <video ref={videoRef} muted playsInline />
            {!cameraActive && <div className="camera-placeholder"><div className="scan-frame"><span /><span /><span /><span /></div><strong>Camera is ready</strong><p>Start scanning and point the camera at the ticket QR.</p></div>}
          </div>
          {cameraError && <div className="inline-error">{cameraError} Camera access generally requires localhost or HTTPS.</div>}
          <div className="camera-actions"><button className="primary-button" disabled={cameraActive || busy} onClick={() => { setResult(null); setCameraActive(true); }}>▣ Start camera</button><button className="secondary-button" disabled={!cameraActive} onClick={() => setCameraActive(false)}>Stop camera</button></div>
          <form className="manual-qr-form" onSubmit={submitManual}><label>Manual QR payload (testing / camera fallback)<textarea value={manualPayload} onChange={e => setManualPayload(e.target.value)} rows="2" placeholder="Paste the decoded NX27|v1|… QR payload here" /></label><button className="secondary-button" disabled={busy || !manualPayload.trim()}>Validate payload</button></form>
        </section>
        <section className="panel result-panel">
          <div className="panel-heading"><div><h2>Scan result</h2><p>Entry decision from the central API</p></div></div>
          {!result ? <div className="empty-result"><div className="empty-result-icon">⌁</div><strong>Waiting for a scan</strong><p>The validation result will appear here.</p></div> : <div className={`scan-result ${isSuccess ? 'success' : 'failure'}`}>
            <div className="result-symbol">{isSuccess ? '✓' : '!'}</div>
            <span className="result-code">{result.code}</span>
            <h3>{isSuccess ? 'Entry approved' : result.code === 'DUPLICATE' ? 'Ticket already used' : 'Entry not approved'}</h3>
            <p>{result.message}</p>
            {result.ticketNumber && <div className="result-details"><div><span>Ticket number</span><b className="mono">{result.ticketNumber}</b></div><div><span>Ticket type</span><b>{result.ticketType || '—'}</b></div><div><span>Ticket status</span><b>{result.status || '—'}</b></div>{result.redeemedAt && <div><span>First redemption</span><b>{formatDate(result.redeemedAt)}</b></div>}{result.previousGate && <div><span>First gate</span><b>{result.previousGate}</b></div>}</div>}
            <button className="secondary-button full-button" onClick={() => { setResult(null); setManualPayload(''); setCameraActive(true); }}>Ready for next ticket · Start scanner</button>
          </div>}
        </section>
      </div>
      <section className="panel backup-panel"><div className="panel-heading"><div><h2>Damaged QR recovery</h2><p>Use only when the printed QR cannot be scanned. Both fields are required.</p></div><span className="backup-icon">⌕</span></div>
        <form className="backup-form" onSubmit={submitBackup}><label>Ticket serial number<input value={ticketNumber} onChange={e => setTicketNumber(e.target.value.toUpperCase())} placeholder="NX27-OFF-0001" required /></label><label>Printed backup code<input value={backupCode} onChange={e => setBackupCode(e.target.value.toUpperCase())} placeholder="XXXX-XXXX" autoCapitalize="characters" required /></label><button className="primary-button" disabled={busy || !ticketNumber.trim() || !backupCode.trim()}>Verify & redeem ticket</button></form>
        <div className="notice-line">Backup attempts are logged and temporarily locked after repeated incorrect codes. Never accept a serial number alone.</div>
      </section>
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
  const isSuperAdmin = auth?.roles?.includes('ROLE_SUPER_ADMIN');

  const loadDashboard = useCallback(async () => {
    if (!auth || !auth.roles?.includes('ROLE_ADMIN')) return;
    const data = await apiRequest('/api/admin/dashboard', auth);
    setDashboard(data);
  }, [auth]);

  const loadTickets = useCallback(async () => {
    if (!auth || !auth.roles?.includes('ROLE_ADMIN')) return;
    setLoading(true);
    try { setTickets(await apiRequest('/api/admin/tickets', auth)); }
    finally { setLoading(false); }
  }, [auth]);

  const refreshAll = useCallback(async () => {
    if (!isAdmin) return;
    try { await Promise.all([loadDashboard(), loadTickets()]); }
    catch (err) { setToast(err.message); }
  }, [isAdmin, loadDashboard, loadTickets]);

  useEffect(() => {
    if (auth) {
      sessionStorage.setItem(AUTH_KEY, JSON.stringify(auth));
      setView(auth.roles?.includes('ROLE_ADMIN') ? 'dashboard' : 'scanner');
    } else {
      sessionStorage.removeItem(AUTH_KEY);
    }
  }, [auth]);

  useEffect(() => {
    if (auth && isAdmin) refreshAll();
  }, [auth, isAdmin, refreshAll]);

  useEffect(() => {
    if (!auth || !isAdmin || view !== 'dashboard') return undefined;
    const timer = window.setInterval(() => loadDashboard().catch(() => {}), 8000);
    return () => window.clearInterval(timer);
  }, [auth, isAdmin, view, loadDashboard]);

  useEffect(() => {
    if (!toast) return undefined;
    const timer = window.setTimeout(() => setToast(''), 4500);
    return () => window.clearTimeout(timer);
  }, [toast]);

  async function importBatch(file) {
    setImporting(true);
    try {
      const form = new FormData();
      form.append('file', file);
      const result = await apiRequest('/api/admin/batches/import', auth, { method: 'POST', body: form });
      setToast(`${result.message} Added ${result.inserted}; already imported ${result.alreadyImported}.`);
      await refreshAll();
      return result;
    } catch (err) {
      setToast(err.message);
      throw err;
    } finally { setImporting(false); }
  }

  async function activateTicket(ticketNumber, paymentReference) {
    await apiRequest(`/api/admin/tickets/${encodeURIComponent(ticketNumber)}/activate`, auth, {
      method: 'POST', body: JSON.stringify({ paymentReference })
    });
    setToast(`${ticketNumber} activated. Entry is now valid.`);
    await refreshAll();
  }

  async function changeTicketPrice(ticketNumber, sellingPriceInr, reason) {
    await apiRequest(`/api/admin/tickets/${encodeURIComponent(ticketNumber)}/price`, auth, {
      method: 'POST', body: JSON.stringify({ sellingPriceInr, reason })
    });
    setToast(`${ticketNumber} selling price updated.`);
    await refreshAll();
  }

  async function cancelTicket(ticketNumber) {
    if (!window.confirm(`Cancel ${ticketNumber}? It will no longer be accepted at the gate.`)) return;
    try {
      await apiRequest(`/api/admin/tickets/${encodeURIComponent(ticketNumber)}/cancel`, auth, { method: 'POST' });
      setToast(`${ticketNumber} cancelled.`);
      await refreshAll();
    } catch (err) { setToast(err.message); }
  }

  async function deleteTickets(ticketNumbers) {
    if (!isSuperAdmin) throw new Error('Super-admin permission required.');
    const result = await apiRequest('/api/admin/tickets', auth, { method: 'DELETE', body: JSON.stringify({ ticketNumbers }) });
    setToast(`Deleted ${result.deleted} ticket(s) permanently.`);
    await refreshAll();
  }

  async function exportReport() {
    try {
      const response = await fetch(`${API_BASE_URL}/api/admin/reports/attendance.csv`, { headers: { Authorization: auth.header } });
      if (!response.ok) throw new Error('Could not download the attendance report.');
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'nexora-attendance-report.csv';
      link.click();
      URL.revokeObjectURL(url);
    } catch (err) { setToast(err.message); }
  }

  const pageTitle = useMemo(() => ({ dashboard: 'Overview', tickets: 'Ticket stock', scanner: 'Gate scanner' }[view] || 'Nexora'), [view]);

  if (!auth) return <LoginScreen onLogin={setAuth} />;

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand-lockup sidebar-brand"><div className="brand-mark">N</div><div><div className="brand-name">NEXORA</div><div className="brand-subtitle">EVENT OPERATIONS</div></div></div>
        <div className="sidebar-event"><span>ACTIVE EVENT</span><strong>UNBOUND 2K27</strong><small>31 DEC · JAVAJI MIX</small></div>
        <nav className="side-nav">
          {isAdmin && <><button className={view === 'dashboard' ? 'selected' : ''} onClick={() => setView('dashboard')}><span>▦</span> Overview</button><button className={view === 'tickets' ? 'selected' : ''} onClick={() => setView('tickets')}><span>▤</span> Ticket stock</button></>}
          <button className={view === 'scanner' ? 'selected' : ''} onClick={() => setView('scanner')}><span>▣</span> Gate scanner</button>
        </nav>
        <div className="sidebar-bottom"><div className="user-chip"><div className="avatar">{auth.username.slice(0, 1).toUpperCase()}</div><div><strong>{auth.username}</strong><small>{isSuperAdmin ? 'Super administrator' : isAdmin ? 'Administrator' : 'Gate staff'}</small></div></div><button className="logout-button" onClick={() => setAuth(null)}>↪ Sign out</button></div>
      </aside>
      <main className="main-content">
        <header className="topbar"><div className="mobile-brand">NEXORA <span>OPERATIONS</span></div><div className="breadcrumb">Event operations <span>/</span> <b>{pageTitle}</b></div><div className="topbar-right"><span className="secure-tag">● SECURE SESSION</span><div className="top-avatar">{auth.username.slice(0, 1).toUpperCase()}</div></div></header>
        <div className="content-area">
          {view === 'dashboard' && isAdmin && <Dashboard dashboard={dashboard} onRefresh={() => refreshAll()} onExport={exportReport} />}
          {view === 'tickets' && isAdmin && <TicketInventory tickets={tickets} onRefresh={loadTickets} onImport={importBatch} onActivate={activateTicket} onCancel={cancelTicket} onDelete={deleteTickets} onPriceChange={changeTicketPrice} canDelete={isSuperAdmin} importing={importing} onExport={exportReport} />}
          {view === 'scanner' && <Scanner auth={auth} onScanComplete={isAdmin ? loadDashboard : undefined} />}
          {loading && view === 'tickets' && <div className="loading-bar">Refreshing ticket inventory…</div>}
        </div>
      </main>
      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}
