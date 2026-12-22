import React from 'react';
export function Notice({ error, message }) {
  return <>{error && <p role="alert" className="notice error">{error}</p>}{message && <p role="status" className="notice success">{message}</p>}</>;
}
export function Field({ label, children }) { return <label className="field"><span>{label}</span>{children}</label>; }
export function Section({ title, description, children }) {
  return <section className="section"><h2>{title}</h2>{description && <p className="muted">{description}</p>}{children}</section>;
}
export function Status({ children }) { return <span className={'status ' + (children === 'Cancelled' || children === 'Failed' ? 'neutral' : children === 'Paid' ? 'paid' : '')}>{children}</span>; }
export function Empty({ children }) { return <div className="empty">{children}</div>; }

