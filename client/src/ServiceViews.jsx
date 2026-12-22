import React, { useEffect, useState } from 'react';
import { api, money, today } from './api.js';
import { Field, Section, Status, Empty, Notice } from './ui.jsx';

function Rating({ value, count }) {
  return value == null ? <span className="muted">No reviews yet</span> : <span className="rating" aria-label={value + ' out of 5 stars, ' + count + (count === 1 ? ' review' : ' reviews')}>★ {value.toFixed(1)} <small>({count} {count === 1 ? 'review' : 'reviews'})</small></span>;
}
function ReviewList({ electrician, refreshKey }) {
  const [reviews, setReviews] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    setError('');
    api('/electricians/' + electrician.id + '/reviews').then(result => { if (active) setReviews(result); }).catch(e => { if (active) setError(e.message); });
    return () => { active = false; };
  }, [electrician.id, refreshKey]);
  return <div className="review-list">
    <h3>Customer reviews</h3><Notice error={error}/>
    {reviews == null && !error ? <small>Loading reviews…</small> : reviews?.length === 0 ? <small>No completed bookings have been reviewed yet.</small> : reviews?.map(r => <article className="review" key={r.id}><div className="record-head"><strong>{r.reviewerName}</strong><span aria-label={r.rating + ' out of 5 stars'} className="rating">{'★'.repeat(r.rating)}{'☆'.repeat(5-r.rating)}</span></div><p>{r.comment}</p><small>{new Date(r.createdAt).toLocaleDateString('en-IN')}</small></article>)}
  </div>;
}
export function Timeline({ booking }) {
  const history = booking.history?.length ? booking.history : [{ status: booking.status, at: booking.updatedAt || booking.createdAt }];
  return <ol className="timeline" aria-label="Booking status history">{history.map((h,i) => <li className={i === history.length - 1 ? 'current' : ''} key={i}><span className="timeline-circle"/><div><strong>{h.status}</strong><small>{new Date(h.at).toLocaleString('en-IN', { dateStyle:'medium', timeStyle:'short' })}{h.actorRole ? ' · ' + h.actorRole : ''}</small></div></li>)}</ol>;
}
function ReviewForm({ booking, refresh, run, busy }) {
  const [rating, setRating] = useState(5);
  return <form className="review-form stack" onSubmit={e => {
    e.preventDefault(); const form = e.currentTarget;
    run(async () => {
      await api('/bookings/' + booking._id + '/review', { method:'POST', body: { rating, comment: new FormData(form).get('comment') } });
      await refresh();
    }, 'Review submitted.');
  }}>
    <h3>Rate your completed service</h3>
    <fieldset className="rating-field"><legend>Rating out of 5</legend><div className="star-controls">{[1,2,3,4,5].map(n => <button type="button" aria-label={n + ' star' + (n === 1 ? '' : 's')} aria-pressed={rating === n} key={n} disabled={busy} className={n <= rating ? 'star filled' : 'star'} onClick={() => setRating(n)}>{n <= rating ? '★' : '☆'}</button>)}<span>{rating}/5</span></div></fieldset>
    <Field label="Your feedback"><textarea name="comment" minLength={3} maxLength={500} required rows={3} placeholder="Describe your demo service experience" /></Field>
    <button className="primary" disabled={busy}>Submit review</button>
  </form>;
}
function CustomerBooking({ b, refresh, run, busy }) {
  return <article className="record"><div className="record-head"><strong>{b.electricianName}</strong><Status>{b.status}</Status></div><p>{b.date} · {money(b.feePaise)}</p><small>{b.address}</small><Timeline booking={b}/>
    {b.allowedActions?.includes('Cancelled') && <button className="text-button danger" disabled={busy} onClick={() => run(async () => { await api('/bookings/' + b._id + '/cancel', { method:'PATCH', body: {} }); await refresh(); }, 'Booking cancelled.')}>Cancel booking</button>}
    {b.status === 'Completed' && (b.reviewed ? <p className="review-complete">✓ Review submitted</p> : <ReviewForm booking={b} refresh={refresh} run={run} busy={busy}/>)}
  </article>;
}
export function Bookings({ electricians, data, refresh, run, busy }) {
  const [selected, setSelected] = useState('');
  const [showReviews, setShowReviews] = useState('');
  return <>
    <Section title="Find an electrician" description="Only demo-approved profiles are listed. Verification in this academic app does not certify real-world qualifications.">
      {electricians.length === 0 ? <Empty>No approved electricians yet. Create an electrician account and approve its demo application from an admin account.</Empty> : <div className="grid three">{electricians.map(e => <article className={'profile-card ' + (e.id === selected ? 'selected' : '')} key={e.id}>
        <div className="record-head"><div className="avatar">{e.name.split(' ').map(part => part[0]).slice(0,2).join('')}</div><span className="verified-label">✓ Demo verified</span></div>
        <h3>{e.name}</h3><p>{e.specialty}</p><small>{e.area} · {e.experienceYears} years</small><div className="rating-row"><Rating value={e.rating} count={e.reviewCount}/></div>
        <div className="record-head"><strong>{money(e.feePaise)}</strong><button className="secondary" disabled={busy} onClick={() => setSelected(e.id)}>{e.id === selected ? 'Selected' : 'Select'}</button></div>
        <button className="text-button" onClick={() => setShowReviews(showReviews === e.id ? '' : e.id)}>{showReviews === e.id ? 'Hide reviews' : 'Read reviews'}</button>
        {showReviews === e.id && <ReviewList electrician={e} refreshKey={e.reviewCount}/>}
      </article>)}</div>}
    </Section>
    <div className="split">
      <Section title="Request a booking">
        <form className="stack" onSubmit={e => { e.preventDefault(); const form = e.currentTarget;
          run(async () => { await api('/bookings', { method:'POST', body: Object.fromEntries(new FormData(form)) }); form.reset(); setSelected(''); await refresh(); }, 'Demo booking requested.');
        }}>
          <Field label="Electrician"><select name="electricianId" value={selected} onChange={e => setSelected(e.target.value)} required><option value="">Select a profile</option>{electricians.map(e => <option value={e.id} key={e.id}>{e.name}</option>)}</select></Field>
          <Field label="Preferred date"><input type="date" name="date" min={today()} required /></Field>
          <Field label="Address"><textarea name="address" rows={3} minLength={8} maxLength={300} required placeholder="Fictional service address" /></Field>
          <button className="primary" disabled={busy || !selected}>Request booking</button>
        </form>
      </Section>
      <Section title="Your bookings" description="Follow the timestamped service timeline as the assigned electrician updates the status.">
        {data.length === 0 ? <Empty>No bookings yet.</Empty> : <div className="records">{data.map(b => <CustomerBooking key={b._id} b={b} refresh={refresh} run={run} busy={busy}/>)}</div>}
      </Section>
    </div>
  </>;
}
export function ElectricianProfile({ profile, refresh, run, busy }) {
  const version = profile?.updatedAt || 'new';
  return <div className="split">
    <Section title="Electrician application" description="Submit fictional experience and credential details for admin review. Never upload actual government IDs or license documents.">
      {profile?.verificationStatus === 'Verified' ? <><div className="notice success">✓ Your demo profile is approved and visible in the customer directory.</div><dl className="details"><dt>Business name</dt><dd>{profile.name}</dd><dt>Area</dt><dd>{profile.area}</dd><dt>Specialty</dt><dd>{profile.specialty}</dd><dt>Experience</dt><dd>{profile.experienceYears} years</dd><dt>Service fee</dt><dd>{money(profile.feePaise)}</dd></dl></> :
        <form key={version} className="stack" onSubmit={e => {
          e.preventDefault(); const raw = Object.fromEntries(new FormData(e.currentTarget));
          const body = { ...raw, experienceYears: Number(raw.experienceYears), feePaise: Math.round(Number(raw.feeRupees) * 100) }; delete body.feeRupees;
          run(async () => { await api('/electrician/profile', { method:'PUT', body }); await refresh(); }, 'Application submitted for review.');
        }}>
          <Field label="Display / business name"><input name="name" defaultValue={profile?.name || ''} minLength={2} maxLength={80} required/></Field>
          <Field label="Service area"><input name="area" defaultValue={profile?.area || ''} minLength={2} maxLength={100} required placeholder="South Bengaluru"/></Field>
          <Field label="Specialty"><input name="specialty" defaultValue={profile?.specialty || ''} minLength={3} maxLength={160} required placeholder="Lighting and home wiring"/></Field>
          <Field label="Experience (years)"><input name="experienceYears" type="number" min={0} max={60} step={1} defaultValue={profile?.experienceYears ?? ''} required/></Field>
          <Field label="Service fee in ₹"><input name="feeRupees" type="number" step=".01" min={1} max={100000} defaultValue={profile?.feePaise ? profile.feePaise / 100 : ''} required/></Field>
          <Field label="Demo credential reference"><textarea name="credentialReference" minLength={4} maxLength={300} rows={3} defaultValue={profile?.credentialReference || ''} required placeholder="DEMO-CERT-001; fictional training certificate"/></Field>
          <button className="primary" disabled={busy}>{profile ? 'Resubmit for review' : 'Submit application'}</button>
        </form>}
    </Section>
    <Section title="Verification status">
      {profile ? <><Status>{profile.verificationStatus}</Status><p className="muted" style={{marginTop:12}}>{profile.verificationStatus === 'Pending' ? 'An admin needs to review your submitted details.' : profile.verificationStatus === 'Verified' ? 'Customers can now request demo bookings.' : 'Review the feedback below and resubmit.'}</p>{profile.decisionReason && <div className="notice error" style={{marginTop:12}}>{profile.decisionReason}</div>}{profile.reviewedAt && <small>Reviewed {new Date(profile.reviewedAt).toLocaleString('en-IN')}</small>}</> : <Empty>Submit an application to get started.</Empty>}
    </Section>
  </div>;
}
export function AssignedBookings({ data, run, refresh, busy }) {
  return <Section title="Assigned service requests" description="Update the booking as work progresses. The customer timeline updates automatically.">
    {!data.length ? <Empty>No bookings have been assigned to you yet.</Empty> : <div className="grid two">{data.map(b => <article key={b._id} className="record"><div className="record-head"><strong>Booking #{b._id.slice(-6).toUpperCase()}</strong><Status>{b.status}</Status></div><p>{b.date} · {money(b.feePaise)}</p><small>{b.address}</small><Timeline booking={b}/>
      <div className="action-row">{b.allowedActions?.map(status => <button className={status === 'Declined' ? 'secondary' : 'primary'} disabled={busy} key={status} onClick={() => run(async () => { await api('/bookings/' + b._id + '/status', { method:'PATCH', body: { status } }); await refresh(); }, 'Booking updated to ' + status + '.')}>{status === 'Accepted' ? 'Accept booking' : status === 'Declined' ? 'Decline' : status === 'Completed' ? 'Mark completed' : 'Mark ' + status.toLowerCase()}</button>)}</div>
    </article>)}</div>}
  </Section>;
}
function ApplicationCard({ a, refresh, run, busy }) {
  const [reason, setReason] = useState('');
  const [rejecting, setRejecting] = useState(false);
  function decide(decision) {
    run(async () => { await api('/admin/electricians/' + a._id + '/decision', { method:'PATCH', body: { decision, reason, expectedUpdatedAt: a.updatedAt } }); await refresh(); setRejecting(false); }, 'Application ' + decision.toLowerCase() + '.');
  }
  return <article className="record"><div className="record-head"><strong>{a.name}</strong><Status>{a.verificationStatus}</Status></div><dl className="details"><dt>Service area</dt><dd>{a.area}</dd><dt>Specialty</dt><dd>{a.specialty}</dd><dt>Experience</dt><dd>{a.experienceYears} years</dd><dt>Service fee</dt><dd>{money(a.feePaise)}</dd><dt>Private demo reference</dt><dd>{a.credentialReference}</dd></dl>
    {a.decisionReason && <p>Feedback: {a.decisionReason}</p>}
    {a.verificationStatus === 'Pending' && <><div className="action-row"><button className="primary" disabled={busy} onClick={() => decide('Verified')}>Approve demo profile</button><button className="secondary" disabled={busy} onClick={() => setRejecting(!rejecting)}>{rejecting ? 'Close' : 'Reject'}</button></div>{rejecting && <form className="stack" style={{marginTop:14}} onSubmit={e => { e.preventDefault(); decide('Rejected'); }}><Field label="Reason for rejection"><textarea value={reason} onChange={e => setReason(e.target.value)} minLength={3} maxLength={300} rows={3} required/></Field><button className="secondary" disabled={busy}>Confirm rejection</button></form>}</>}
  </article>;
}
export function AdminApplications({ applications, refresh, run, busy }) {
  const pending = applications.filter(a => a.verificationStatus === 'Pending');
  const reviewed = applications.filter(a => a.verificationStatus !== 'Pending');
  return <><div className="safety"><strong>Academic verification only</strong> Approve or reject fictional credential references. This app has no external credential or identity validation and cannot establish real qualifications.</div><Section title={'Pending applications (' + pending.length + ')'}>{!pending.length ? <Empty>No applications are waiting for review.</Empty> : <div className="grid two">{pending.map(a => <ApplicationCard a={a} key={a._id + a.updatedAt} refresh={refresh} run={run} busy={busy}/>)}</div>}</Section><Section title="Reviewed applications">{!reviewed.length ? <Empty>No decisions recorded yet.</Empty> : <div className="grid two">{reviewed.map(a => <ApplicationCard a={a} key={a._id + a.updatedAt} refresh={refresh} run={run} busy={busy}/>)}</div>}</Section></>;
}
