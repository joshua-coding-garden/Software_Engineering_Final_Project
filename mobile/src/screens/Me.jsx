import React from 'react';
import { Bi } from '../ui.jsx';

const ROLES = {
  admin: ['系辦管理員', 'Administrator'],
  teacher: ['老師', 'Teacher'],
  student: ['學生', 'Student'],
};

export default function Me({ user, onLogout }) {
  const [roleZh, roleEn] = ROLES[user.role] || [user.role, ''];
  const links = [
    ['/', '空間查詢', 'Space search'],
    ['/courses', '課程排課', 'Course scheduling'],
    ['/reservations/', '借用預約', 'Reservations'],
    ...(user.role === 'admin' ? [
      ['/admin', '空間管理', 'Manage spaces'],
      ['/admin/users', '帳號管理', 'Manage accounts'],
      ['/reservations/admin/review', '借用審核', 'Review reservations'],
    ] : []),
  ];

  return (
    <>
      <section className="card profile">
        <div className="avatar" aria-hidden="true">{(user.name || user.username).slice(0, 1)}</div>
        <div className="row-main">
          <strong>{user.name}</strong>
          <span className="meta">{user.username} · {roleZh} {roleEn}</span>
          {user.department ? <span className="meta">{user.department}</span> : null}
          {user.email ? <span className="meta">{user.email}</span> : null}
        </div>
      </section>

      <h3><Bi zh="桌面版頁面" en="Desktop pages" /></h3>
      <ul className="list links">
        {links.map(([href, zh, en]) => (
          <li key={href}>
            <a className="card row" href={href}>
              <span className="row-main"><strong>{zh}</strong><small lang="en">{en}</small></span>
              <span aria-hidden="true">›</span>
            </a>
          </li>
        ))}
      </ul>

      <button type="button" className="button danger" onClick={onLogout}>
        <Bi zh="登出" en="Log Out" />
      </button>
    </>
  );
}
