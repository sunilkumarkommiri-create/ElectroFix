import React, { useEffect, useState, useRef, useCallback } from 'react';
import { api, money, googleToken, loadCheckout } from './api.js';
import { Notice, Field, Section, Status, Empty } from './ui.jsx';
import { Bookings, ElectricianProfile, AssignedBookings, AdminApplications } from './ServiceViews.jsx';

function Account({ onLogin, googleEnabled }) {
  const [register, setRegister] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(event) {
    event.preventDefault(); setError(''); setBusy(true);
    const values = Object.fromEntries(new FormData(event.currentTarget));
    try { onLogin(await api('/auth/' + (register ? 'register' : 'login'), { method: 'POST', body: values })); }
    catch (err) { setError(err.message); } finally { setBusy(false); }
  }
  async function google() {
    setBusy(true); setError('');
    try { onLogin(await api('/auth/google', { method: 'POST', body: { idToken: await googleToken() } })); }
    catch (err) { setError(err.message); } finally { setBusy(false); }
  }
  return <main className="auth-layout">
    <div className="auth-intro"><div className="bolt">ϟ</div><h1>Electrical care, simplified.</h1><p>Report faults, request an electrician and shop for electrical essentials in one place.</p><div className="intro-note">ElectroFix is a learning-project demo, not an emergency service.</div></div>
    <div className="auth-card"><h2>{register ? 'Create your account' : 'Welcome back'}</h2>
      <p className="muted">{register ? 'Get started with ElectroFix.' : 'Sign in to manage your requests.'}</p>
      <Notice error={error} />
      <form onSubmit={submit} className="stack">
        {register && <Field label="Account type"><select name="role" defaultValue="customer"><option value="customer">Customer</option><option value="electrician">Electrician</option></select></Field>}
        {register && <Field label="Full name"><input name="name" minLength={2} maxLength={80} required autoComplete="name" placeholder="Your name" /></Field>}
        <Field label="Email"><input name="email" type="email" required autoComplete="email" placeholder="you@example.com" /></Field>
        <Field label="Password"><input name="password" type="password" minLength={8} maxLength={72} autoComplete={register ? 'new-password' : 'current-password'} required placeholder="At least 8 characters" /></Field>
        <button className="primary" disabled={busy}>{busy ? 'Please wait…' : register ? 'Create account' : 'Sign in'}</button>
      </form>
      {googleEnabled && <button className="secondary full" disabled={busy} onClick={google}>Continue with Google (customer)</button>}
      <p className="switch">{register ? 'Already registered?' : 'New to ElectroFix?'} <button className="text-button" onClick={() => { setRegister(!register); setError(''); }}>{register ? 'Sign in' : 'Create an account'}</button></p>
    </div>
  </main>;
}

function Faults({ data, refresh, run, busy }) {
  return <div className="split">
    <Section title="Report a fault" description="Submit a non-emergency electrical issue for your records.">
      <div className="safety"><strong>Electrical emergency?</strong> If there is smoke, fire, sparking or exposed live wiring, stay away and contact local emergency services or a qualified electrician. This demo does not dispatch help.</div>
      <form className="stack" onSubmit={e => { e.preventDefault(); const form = e.currentTarget; run(async () => { await api('/faults', { method: 'POST', body: Object.fromEntries(new FormData(form)) }); form.reset(); await refresh(); }, 'Fault reported.'); }}>
        <Field label="Category"><select name="category" required><option>Power outage</option><option>Lighting</option><option>Switches &amp; sockets</option><option>Other</option></select></Field>
        <Field label="Address"><input name="address" minLength={8} maxLength={300} required placeholder="Service address" /></Field>
        <Field label="Description"><textarea name="description" minLength={10} maxLength={1000} required rows={4} placeholder="Describe what happened" /></Field>
        <button className="primary" disabled={busy}>Submit report</button>
      </form>
    </Section>
    <Section title="Your fault reports">
      {data.length === 0 ? <Empty>No fault reports yet.</Empty> : <div className="records">{data.map(f => <article className="record" key={f._id}><div className="record-head"><strong>{f.category}</strong><Status>{f.status}</Status></div><p>{f.description}</p><small>{f.address} · {new Date(f.createdAt).toLocaleDateString('en-IN')}</small>{f.status === 'Reported' && <button className="text-button danger" disabled={busy} onClick={() => run(async () => { await api('/faults/' + f._id + '/cancel', { method: 'PATCH', body: {} }); await refresh(); }, 'Report cancelled.')}>Cancel report</button>}</article>)}</div>}
    </Section>
  </div>;
}

function Store({ products, orders, refresh, run, busy, paymentEnabled, user }) {
  const [cart, setCart] = useState({});
  const [address, setAddress] = useState('');
  const selected = products.filter(p => cart[p.id] > 0);
  const total = selected.reduce((sum, p) => sum + p.pricePaise * cart[p.id], 0);
  function change(id, qty) { setCart(prev => ({ ...prev, [id]: Math.max(0, Math.min(10, qty)) })); }
  function checkout(mode) {
    run(async () => {
      if (mode === 'razorpay') await loadCheckout();
      const { order, checkout } = await api('/orders', { method: 'POST', body: { mode, address, items: selected.map(p => ({ productId: p.id, quantity: cart[p.id] })) } });
      await refresh();
      if (!checkout) { setCart({}); setAddress(''); return; }
      await new Promise((resolve, reject) => {
        const payment = new window.Razorpay({
          ...checkout, name: 'ElectroFix (test)', description: 'Electrical essentials',
          prefill: { name: user.name, email: user.email },
          theme: { color: '#167569' },
          handler: async response => {
            try { await api('/orders/' + order._id + '/verify', { method: 'POST', body: response }); setCart({}); setAddress(''); await refresh(); resolve(); }
            catch (err) { reject(err); }
          },
          modal: { ondismiss: () => reject(new Error('Test payment closed; order remains pending.')) }
        });
        payment.on('payment.failed', () => reject(new Error('Test payment failed; order remains pending.')));
        payment.open();
      });
    }, mode === 'demo' ? 'Demo order placed. No payment was made.' : 'Test payment verified.');
  }
  return <><div className="split store-split">
    <Section title="Electrical essentials" description="Fictional catalog for the learning project.">
      <div className="grid two">{products.map(p => <article className="product-card" key={p.id}><div className="product-art" aria-hidden="true">{p.symbol}</div><small>{p.category}</small><h3>{p.name}</h3><p>{p.description}</p><div className="record-head"><strong>{money(p.pricePaise)}</strong><button className="secondary" disabled={busy || (cart[p.id] || 0) >= 10} onClick={() => change(p.id, (cart[p.id] || 0) + 1)}>+ Add</button></div></article>)}</div>
    </Section>
    <Section title="Your cart">
      {!selected.length ? <Empty>Your cart is empty.</Empty> : <><div className="cart-list">{selected.map(p => <div className="cart-row" key={p.id}><div><strong>{p.name}</strong><small>{money(p.pricePaise * cart[p.id])}</small></div><div className="quantity"><button disabled={busy} aria-label={'Decrease ' + p.name} onClick={() => change(p.id, cart[p.id] - 1)}>−</button><span>{cart[p.id]}</span><button disabled={busy || cart[p.id] >= 10} aria-label={'Increase ' + p.name} onClick={() => change(p.id, cart[p.id] + 1)}>+</button></div></div>)}</div><div className="total"><span>Total</span><strong>{money(total)}</strong></div><form className="stack" onSubmit={e => { e.preventDefault(); checkout('demo'); }}>
      <Field label="Delivery address"><textarea required minLength={8} maxLength={300} rows={3} value={address} onChange={e => setAddress(e.target.value)} placeholder="Demo delivery address" /></Field>
      <button className="primary" disabled={busy}>Place demo order (unpaid)</button>
      {paymentEnabled && <button className="secondary" type="button" disabled={busy || address.trim().length < 8} onClick={() => checkout('razorpay')}>Pay with Razorpay test mode</button>}
      <small>No items will be shipped. Demo orders are unpaid.</small>
      </form></>}
    </Section>
  </div><Section title="Order history">{orders.length === 0 ? <Empty>No orders yet.</Empty> : <div className="records">{orders.map(o => <article className="record" key={o._id}><div className="record-head"><strong>{o.items.map(line => line.name + ' × ' + line.quantity).join(', ')}</strong><Status>{o.status}</Status></div><p>{money(o.amountPaise)} · {new Date(o.createdAt).toLocaleDateString('en-IN')}</p><small>{o.address}</small></article>)}</div>}</Section></>;
}

function Dashboard({ user, config, onLogout }) {
  const role = user.role || 'customer';
  const customer = role === 'customer';
  const electrician = role === 'electrician';
  const [tab, setTab] = useState(customer ? 'Overview' : electrician ? 'My profile' : 'Applications');
  const [data, setData] = useState({ faults: [], bookings: [], orders: [], electricians: [], products: [], profile: null, applications: [] });
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [connected, setConnected] = useState(false);
  const seq = useRef(0);
  const refresh = useCallback(async () => {
    const version = ++seq.current;
    const entries = customer ? [['faults','/faults'],['bookings','/bookings'],['orders','/orders'],['electricians','/electricians'],['products','/products']]
      : electrician ? [['bookings','/bookings'],['profile','/electrician/profile']]
      : [['applications','/admin/electricians']];
    const values = await Promise.all(entries.map(([, url]) => api(url)));
    if (version === seq.current) setData(previous => ({ ...previous, ...Object.fromEntries(entries.map(([key],i) => [key, values[i]])) }));
  }, [customer, electrician]);
  useEffect(() => {
    let active = true, timer;
    const load = () => { if (active) refresh().catch(e => { if (active) setError(e.message); }); };
    load();
    const stream = new EventSource('/api/events');
    stream.addEventListener('ready', () => { setConnected(true); load(); });
    stream.addEventListener('update', () => { clearTimeout(timer); timer = setTimeout(load, 150); });
    stream.onerror = () => setConnected(false);
    return () => { active = false; ++seq.current; clearTimeout(timer); stream.close(); };
  }, [refresh]);
  async function run(fn, success) {
    setError(''); setMessage(''); setBusy(true);
    try { await fn(); setMessage(success); } catch (err) { setError(err.message); } finally { setBusy(false); }
  }
  async function logout() {
    try { await api('/auth/logout', { method:'POST', body: {} }); onLogout(); }
    catch (err) { setError(err.message); }
  }
  function navigate(next) { setTab(next); setMessage(''); setError(''); }
  const navItems = customer ? [['Overview','⌂'],['Fault reports','⚠'],['Electricians','⚒'],['Store','▤']] : electrician ? [['My profile','◎'],['Assigned bookings','▤']] : [['Applications','✓']];
  return <div className="shell">
    <aside className="sidebar"><div className="brand"><span className="brand-icon">ϟ</span>ElectroFix</div>
      <nav aria-label="Dashboard">{navItems.map(([name, icon]) => <button className={tab === name ? 'active' : ''} aria-current={tab === name ? 'page' : undefined} key={name} disabled={busy} onClick={() => navigate(name)}><span aria-hidden="true">{icon}</span>{name}</button>)}</nav>
      <div className="side-bottom"><span>Academic demo · {role}</span><button className="signout" disabled={busy} onClick={logout}>Sign out</button></div>
    </aside>
    <main className="workspace">
      <header className="topbar"><div><p className="eyebrow">{role} dashboard</p><h1>{tab}</h1></div><div className="user"><div className="avatar small">{user.name[0]?.toUpperCase()}</div><div><strong>{user.name}</strong><small>{user.email}</small></div></div></header>
      <div className="livebar"><span role="status" className={'live-state ' + (connected ? 'connected' : '')}><span className="live-dot"/>{connected ? 'Live updates connected' : 'Live updates reconnecting'}</span><button className="text-button" disabled={busy} onClick={() => run(refresh, 'Refreshed.')}>Refresh</button></div>
      <Notice error={error} message={message} />
      {customer && tab === 'Overview' && <><div className="hero"><div><h2>Good to see you, {user.name.split(' ')[0]}.</h2><p>Manage electrical service requests and orders from your personal dashboard.</p><button className="hero-button" onClick={() => navigate('Fault reports')}>Report a fault</button></div><span aria-hidden="true" className="hero-bolt">ϟ</span></div>
        <div className="grid three stats">{[['Fault reports', data.faults.filter(f => f.status === 'Reported').length, 'Active reports'], ['Electricians', data.bookings.filter(b => !['Completed','Cancelled','Declined'].includes(b.status)).length, 'Active bookings'], ['Store', data.orders.length, 'Orders']].map(([name, count, label]) => <button className="stat" key={name} onClick={() => navigate(name)}><small>{label}</small><strong>{count}</strong><span>View {name.toLowerCase()} →</span></button>)}</div>
        <Section title="What do you need today?"><div className="grid three">{[['Fault reports','Report and track a non-emergency issue.'],['Electricians','Browse demo-approved electricians, book and track a service.'],['Store','Browse electrical essentials and test checkout.']].map(([name, description]) => <button key={name} className="shortcut" onClick={() => navigate(name)}><strong>{name} →</strong><span>{description}</span></button>)}</div></Section></>}
      {customer && tab === 'Fault reports' && <Faults data={data.faults} refresh={refresh} run={run} busy={busy} />}
      {customer && tab === 'Electricians' && <Bookings electricians={data.electricians} data={data.bookings} refresh={refresh} run={run} busy={busy} />}
      {customer && tab === 'Store' && <Store products={data.products} orders={data.orders} refresh={refresh} run={run} busy={busy} paymentEnabled={config.razorpayEnabled} user={user} />}
      {electrician && tab === 'My profile' && <ElectricianProfile profile={data.profile} refresh={refresh} run={run} busy={busy} />}
      {electrician && tab === 'Assigned bookings' && <AssignedBookings data={data.bookings} refresh={refresh} run={run} busy={busy} />}
      {role === 'admin' && <AdminApplications applications={data.applications} refresh={refresh} run={run} busy={busy} />}
      <footer>ElectroFix · Academic demo · No actual emergency response, dispatch or shipping</footer>
    </main>
  </div>;
}

export default function App() {
  const [user, setUser] = useState(null);
  const [config, setConfig] = useState({});
  const [loading, setLoading] = useState(true);
  const [initialError, setInitialError] = useState('');
  useEffect(() => {
    Promise.all([api('/config').then(setConfig).catch(e => setInitialError(e.message)), api('/auth/me').then(setUser).catch(() => {})]).finally(() => setLoading(false));
  }, []);
  if (loading) return <div className="loading">Loading ElectroFix…</div>;
  return user ? <Dashboard user={user} config={config} onLogout={() => setUser(null)} /> : <><header className="public-header"><div className="brand"><span className="brand-icon">ϟ</span>ElectroFix</div></header>{initialError && <div className="public-alert"><Notice error={initialError} /></div>}<Account onLogin={setUser} googleEnabled={config.googleEnabled} /></>;
}
