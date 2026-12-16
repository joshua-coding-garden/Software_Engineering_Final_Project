import React, { useCallback, useEffect, useState } from 'react';
import { api, slot } from './api.js';
import { Bi, Loading } from './ui.jsx';
import Login from './screens/Login.jsx';
import Spaces from './screens/Spaces.jsx';
import Courses from './screens/Courses.jsx';
import Reservations from './screens/Reservations.jsx';
import Me from './screens/Me.jsx';

const TABS = [
  { id: 'spaces', zh: '空間', en: 'Spaces', icon: 'M4 20V9l8-5 8 5v11h-6v-6h-4v6z' },
  { id: 'courses', zh: '課程', en: 'Courses', icon: 'M4 5h16v14H4zM4 10h16M9 5v14' },
  { id: 'reservations', zh: '借用', en: 'Bookings', icon: 'M6 3v4M18 3v4M4 8h16v12H4zM8 14l3 3 5-6' },
  { id: 'me', zh: '我的', en: 'Me', icon: 'M12 12a4 4 0 100-8 4 4 0 000 8zM4 21c1-4 4-6 8-6s7 2 8 6' },
];

export default function App() {
  const [user, setUser] = useState(undefined); // undefined = 還在確認登入狀態
  const [tab, setTab] = useState('spaces');
  const [booking, setBooking] = useState(null); // 從空間頁按「借用」帶過去的空間

  const refreshUser = useCallback(async () => {
    try {
      setUser(await api('/api/me'));
    } catch {
      setUser(null);
    }
  }, []);

  useEffect(() => { refreshUser(); }, [refreshUser]);

  const onLogin = (loggedIn) => {
    slot.set(loggedIn.session_slot);
    setUser(loggedIn);
  };

  const onLogout = async () => {
    try { await api('/api/logout', { method: 'POST' }); } catch { /* 已經登出也沒關係 */ }
    slot.clear();
    setUser(null);
    setTab('spaces');
  };

  // API 回 401（登入過期）時回到登入畫面
  const onExpired = useCallback(() => setUser(null), []);

  const bookSpace = (space) => {
    setBooking(space);
    setTab('reservations');
  };

  let screen;
  if (user === undefined) {
    screen = <Loading />;
  } else if (tab === 'spaces') {
    screen = <Spaces onBook={bookSpace} />;
  } else if (user === null) {
    screen = <Login onLogin={onLogin} />;
  } else if (tab === 'courses') {
    screen = <Courses user={user} onExpired={onExpired} />;
  } else if (tab === 'reservations') {
    screen = (
      <Reservations
        user={user}
        onExpired={onExpired}
        presetSpace={booking}
        clearPreset={() => setBooking(null)}
      />
    );
  } else {
    screen = <Me user={user} onLogout={onLogout} />;
  }

  return (
    <div className="app">
      <header className="app-head">
        <img src="/static/ncnu-seal.png" alt="" width="34" height="34" />
        <div>
          <h1>管理學院空間系統</h1>
          <small lang="en">NCNU College of Management</small>
        </div>
      </header>

      <main className="app-main" key={tab}>{screen}</main>

      <nav className="tabbar" aria-label="主選單 Main menu">
        {TABS.map((item) => (
          <button
            key={item.id}
            type="button"
            className={tab === item.id ? 'on' : ''}
            aria-current={tab === item.id ? 'page' : undefined}
            onClick={() => setTab(item.id)}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d={item.icon} /></svg>
            <Bi zh={item.zh} en={item.en} />
          </button>
        ))}
      </nav>
    </div>
  );
}
