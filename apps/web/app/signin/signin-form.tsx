'use client';
import { useEffect, useState } from 'react';
import { safeReturnPath } from '../../lib/auth.mjs';

async function post(path: string, body: unknown) {
  const res = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const data = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) throw new Error(data.error || 'Something went wrong. Try again.');
  return data;
}

export default function SignInForm() {
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [step, setStep] = useState<'email' | 'code'>('email');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [googleError, setGoogleError] = useState<string | null>(null);
  const [googleHref, setGoogleHref] = useState('/api/auth/google/start');
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    setGoogleError(q.get('error'));
    setGoogleHref('/api/auth/google/start?return_to=' + encodeURIComponent(safeReturnPath(q.get('return_to'))));
  }, []);

  async function sendCode(e?: React.FormEvent) {
    e?.preventDefault(); setBusy(true); setError(''); setNote('');
    try { await post('/api/auth/request', { email }); setStep('code'); setNote('Code sent. Check your inbox (and spam).'); }
    catch (err) { setError((err as Error).message); }
    finally { setBusy(false); }
  }

  async function verify(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setError('');
    try {
      await post('/api/auth/verify', { email, code });
      window.location.assign(safeReturnPath(new URLSearchParams(window.location.search).get('return_to')));
    } catch (err) { setError((err as Error).message); setBusy(false); }
  }

  return (
    <div className="modal-backdrop" style={{ background: 'var(--cream)', backdropFilter: 'none' }}>
      <main className="modal" aria-labelledby="signin-title">
        <p className="eyebrow">FAIRWAY FRIENDS</p>
        <h2 id="signin-title">{step === 'email' ? 'Sign in' : 'Enter your code'}</h2>
        <p>{step === 'email' ? 'We will email you a 6-digit code. No password needed.' : `We sent a code to ${email}.`}</p>
        {step === 'email' && <>
          <a className="secondary" href={googleHref} style={{ display: 'flex', justifyContent: 'center', marginTop: 20, fontWeight: 600 }}>Continue with Google</a>
          {googleError && <p className="form-error" role="alert">{googleError === 'google_unavailable' ? 'Google sign-in is not set up yet. Use your email instead.' : 'Google sign-in did not finish. Try again or use your email.'}</p>}
          <p className="micro-note" style={{ textAlign: 'center', marginTop: 16 }}>or get a code by email</p>
        </>}
        {step === 'email' ? (
          <form onSubmit={sendCode}>
            <label className="field" style={{ marginTop: 20 }}>Email
              <input type="email" required autoComplete="email" autoFocus value={email} onChange={e => setEmail(e.target.value)} placeholder="you@example.com" />
            </label>
            {error && <p className="form-error" role="alert">{error}</p>}
            <div className="modal-actions"><button className="primary" disabled={busy}>{busy ? 'Sending…' : 'Email me a code'}</button></div>
          </form>
        ) : (
          <form onSubmit={verify}>
            <label className="field" style={{ marginTop: 20 }}>6-digit code
              <input inputMode="numeric" autoComplete="one-time-code" pattern="\d{6}" maxLength={6} required autoFocus value={code} onChange={e => setCode(e.target.value.replace(/\D/g, ''))} placeholder="123456" />
            </label>
            {note && !error && <p className="form-success" role="status">{note}</p>}
            {error && <p className="form-error" role="alert">{error}</p>}
            <div className="modal-actions">
              <button type="button" className="text-button" onClick={() => { setStep('email'); setCode(''); setError(''); }}>Use a different email</button>
              <button type="button" className="secondary" disabled={busy} onClick={() => sendCode()}>Resend</button>
              <button className="primary" disabled={busy || code.length !== 6}>{busy ? 'Checking…' : 'Sign in'}</button>
            </div>
          </form>
        )}
        <p className="micro-note" style={{ marginTop: 18, textAlign: 'center' }}><a href="/privacy">Privacy</a> · <a href="/terms">Terms</a></p>
      </main>
    </div>
  );
}
