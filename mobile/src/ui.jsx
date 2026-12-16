import React, { useEffect } from 'react';

export const WEEKDAYS = ['', '一', '二', '三', '四', '五', '六', '日'];
export const WEEKDAYS_EN = ['', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export const hhmm = (value) => (value || '').slice(0, 5);

export const roomLabel = (item) =>
  item.room_code ? `${item.room_code} ${item.room_name || ''}`.trim() : '';

// 領域類別的標籤，配色和桌面版課程排課頁一樣（styles.css 的 .cat-*）：
// 必修、選修是實心底白字（必修最深），通識、體育是淡色底，比較不搶眼
const CATEGORY_KEYS = { 必修: 'required', 選修: 'elective', 通識: 'general', 體育: 'pe' };
const CATEGORY_EN = { 必修: 'Required', 選修: 'Elective', 通識: 'General Education', 體育: 'Physical Education' };
export const categoryClass = (category) => `cat-${CATEGORY_KEYS[category] ?? 'other'}`;

export function CategoryTag({ category }) {
  if (!category) return null;
  return (
    <span className={`cat-tag ${categoryClass(category)}`}>
      {category} <small lang="en">{CATEGORY_EN[category] ?? ''}</small>
    </span>
  );
}

// 教室的圓點：同一間教室永遠同一個顏色，顏色和桌面版一樣（依 space_id 輪流用 8 種顏色）
const ROOM_COLORS = ['#5182c1', '#59985b', '#c4759c', '#90994e', '#906eb5', '#9f6d4b', '#3a9da2', '#8a9099'];

export function RoomDot({ spaceId }) {
  if (spaceId == null) return null;
  const color = ROOM_COLORS[(Number(spaceId) - 1 + ROOM_COLORS.length) % ROOM_COLORS.length];
  return <i className="room-dot" style={{ '--room': color }} aria-hidden="true" />;
}

// 中文一行、英文小字一行
export function Bi({ zh, en }) {
  return (
    <span className="bi">
      <span>{zh}</span>
      {en ? <small lang="en">{en}</small> : null}
    </span>
  );
}

// 後端訊息「中文\nEnglish」
export function Message({ text, kind = 'error' }) {
  if (!text) return null;
  const [zh, ...en] = String(text).split('\n');
  return (
    <div className={`message ${kind}`} role={kind === 'error' ? 'alert' : 'status'}>
      <strong>{zh}</strong>
      {en.length ? <small lang="en">{en.join(' ')}</small> : null}
    </div>
  );
}

export function Badge({ tone = 'neutral', children }) {
  return <span className={`badge ${tone}`}>{children}</span>;
}

export function Empty({ zh, en }) {
  return (
    <div className="empty">
      <p>{zh}</p>
      {en ? <small lang="en">{en}</small> : null}
    </div>
  );
}

export function Loading() {
  return <div className="empty"><p>載入中…</p><small lang="en">Loading…</small></div>;
}

// 從下方滑出的全螢幕面板
export function Sheet({ title, titleEn, onClose, children, footer }) {
  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = previous; };
  }, []);

  return (
    <div className="sheet" role="dialog" aria-modal="true" aria-label={title}>
      <header className="sheet-head">
        <button type="button" className="icon-button" onClick={onClose} aria-label="關閉 Close">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
        </button>
        <h2><Bi zh={title} en={titleEn} /></h2>
      </header>
      <div className="sheet-body">{children}</div>
      {footer ? <footer className="sheet-foot">{footer}</footer> : null}
    </div>
  );
}

export function Segments({ value, onChange, options }) {
  return (
    <div className="segments" role="tablist">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="tab"
          aria-selected={value === option.value}
          className={value === option.value ? 'on' : ''}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
