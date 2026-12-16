import React, { useState } from 'react';
import { api, slot } from '../api.js';
import { Bi, Message } from '../ui.jsx';

// 登入完成後回到手機版（google_login.py 的 NEXT_PAGES）
const GOOGLE_START = '/auth/google/start?next=/m/';

export default function Login({ onLogin, initialError = '' }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState(initialError);
  const [busy, setBusy] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      onLogin(await api('/api/login', {
        method: 'POST',
        body: { username: username.trim(), password },
      }));
    } catch (problem) {
      setError(problem.message);
      setPassword('');
    } finally {
      setBusy(false);
    }
  };

  // Google 登入：先問伺服器能不能開始（沒設定金鑰、或網址不是本機也不是設定的公開網址時
  // 會回錯誤訊息），可以的話才整頁轉到 Google
  const googleStart = async () => {
    setBusy(true);
    setError('');
    try {
      const response = await fetch(GOOGLE_START, { redirect: 'manual' });
      if (response.type === 'opaqueredirect') {
        slot.clear();
        location.href = GOOGLE_START;
        return;
      }
      const body = await response.json().catch(() => ({}));
      setError(typeof body.detail === 'string'
        ? body.detail : 'Google 登入目前無法使用\nGoogle sign-in is unavailable right now.');
    } catch {
      setError('無法連線到伺服器\nCannot connect to the server.');
    } finally {
      setBusy(false);
    }
  };

  // 首次綁定：用帳密確認身分後，轉到 Google 選帳號
  const googleLink = async () => {
    if (!username.trim() || !password) {
      setError('首次綁定請先填上帳號和密碼\nEnter your username and password before linking.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const result = await api('/auth/google/link?next=/m/', {
        method: 'POST',
        body: { username: username.trim(), password },
      });
      const url = new URL(result.url);
      if (url.origin !== 'https://accounts.google.com') {
        throw new Error('登入網址無效\nInvalid sign-in URL.');
      }
      slot.clear();
      location.href = url.href;
    } catch (problem) {
      setError(problem.message);
    } finally {
      setPassword('');
      setBusy(false);
    }
  };

  return (
    <form className="card login" onSubmit={submit}>
      <h2><Bi zh="登入" en="Log In" /></h2>
      <p className="muted">
        空間查詢、借用預約、課程排課共用同一組帳號。
        <small lang="en">One account for spaces, bookings and courses.</small>
      </p>
      <Message text={error} />

      <label className="field">
        <Bi zh="帳號（學生是學號，也可以填信箱）" en="Username, student ID or email" />
        <input
          value={username}
          onChange={(event) => setUsername(event.target.value)}
          autoComplete="username"
          autoCapitalize="none"
          maxLength={150}
          required
        />
      </label>
      <label className="field">
        <Bi zh="密碼" en="Password" />
        <input
          type="password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          autoComplete="current-password"
          maxLength={100}
          required
        />
      </label>
      <button type="submit" className="button primary" disabled={busy}>
        <Bi zh="登入" en="Log In" />
      </button>

      <div className="separator"><span>或 or</span></div>

      <button type="button" className="button" onClick={googleStart} disabled={busy}>
        <Bi zh="使用 Google 帳號登入" en="Sign in with Google" />
      </button>
      <button type="button" className="button quiet" onClick={googleLink} disabled={busy}>
        <Bi zh="首次綁定 Google 帳號" en="Link a Google account (first time)" />
      </button>

      <p className="muted center">
        還沒有帳號？<a href="/register">註冊 Register</a>
      </p>
    </form>
  );
}
