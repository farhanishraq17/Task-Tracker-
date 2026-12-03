import { useState } from 'react';
import { api } from '../api.js';
import { Sprite } from './pixel.jsx';

const LOGO = ['########', '#......#', '#.....##', '#.#..#.#', '#.##.#.#', '#..#...#', '#......#', '########'];

export default function Login({ onDone, misconfigured }) {
  const [pw, setPw] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setErr('');
    try { await api.auth.login(pw); onDone(); } catch (x) { setErr(x.message); setBusy(false); }
  };
  return (
    <div className="loading-screen">
      <form className="card" onSubmit={submit} style={{ width: 'min(360px, 92vw)', display: 'grid', gap: 14, textAlign: 'center' }}>
        <Sprite rows={LOGO} size={48} className="logo" title="Command Center" style={{ margin: '0 auto' }} />
        <h2>Command Center</h2>
        {misconfigured
          ? <div className="error-box">The server has no AUTH_PASSWORD set, so it is locked.</div>
          : <>
            <input className="input" type="password" value={pw} onChange={(e) => setPw(e.target.value)} placeholder="Password" autoFocus autoComplete="current-password" aria-label="Password" />
            {err && <div className="error-box">{err}</div>}
            <button className="btn btn-primary" disabled={busy || !pw}>{busy ? 'Checking…' : 'Unlock'}</button>
          </>}
      </form>
    </div>
  );
}
