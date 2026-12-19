import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { api } from '../api.js';
import { Badge, Bi, Empty, Loading, Message, Sheet } from '../ui.jsx';

const FLOORS = ['B1', '1F', '2F', '3F', '4F', '5F'];
const TYPES = {
  研討室: 'Seminar Room', 會議室: 'Meeting Room', 會議廳: 'Conference Hall', 一般教室: 'Classroom',
  階梯教室: 'Lecture Hall', 研究室: 'Research Room', 辦公室: 'Office', 系辦: 'Department Office',
};
// 圖釘位置（百分比），和桌面版 static/index.html 的 pinPoints 相同
const PINS = {
  B11: [65.6, 31.4], B15: [65.6, 70.9], B24: [56.6, 89.1], 109: [65.6, 31.3], 112: [65.6, 50.6],
  115: [65.6, 70.5], 217: [65.6, 81.2], 228: [47.6, 89.1], 255: [6.3, 58.5], 260: [6.3, 31.2],
  268: [20.6, 34.1], 371: [20.6, 34.1], 404: [51.1, 39.9], 427: [58.8, 88.9], 429: [54.3, 85.9],
  431: [48.7, 89.1], 443: [12.9, 89.0], 451: [6.3, 81.3], 5100: [4.6, 59.6],
};

function bookable(space) {
  if (space.is_bookable === true) return { tone: 'ok', zh: '可借用', en: 'Bookable' };
  if (space.is_bookable === false) return { tone: 'off', zh: '不開放借用', en: 'Not bookable' };
  return { tone: 'neutral', zh: '借用資格待確認', en: 'Booking status unconfirmed' };
}

function FloorMap({ space }) {
  const viewport = useRef(null);
  const pin = PINS[space.room_code];

  // 平面圖放大成兩倍寬，開啟時把圖釘捲到中間
  useLayoutEffect(() => {
    const box = viewport.current;
    if (!box || !pin) return;
    const center = () => {
      box.scrollLeft = (box.scrollWidth * pin[0]) / 100 - box.clientWidth / 2;
      box.scrollTop = (box.scrollHeight * pin[1]) / 100 - box.clientHeight / 2;
    };
    center();
    const image = box.querySelector('img');
    image?.addEventListener('load', center);
    return () => image?.removeEventListener('load', center);
  }, [pin]);

  return (
    <div className="map-viewport" ref={viewport}>
      <div className="map-stage">
        <img
          src={`/static/maps/floor-${space.floor_code.toLowerCase()}.png`}
          alt={`${space.floor_code} 平面圖 floor plan`}
        />
        {pin ? (
          <svg className="map-pin" style={{ left: `${pin[0]}%`, top: `${pin[1]}%` }} viewBox="0 0 30 40" aria-label="位置 Location">
            <path d="M15 1C7.4 1 1.5 6.8 1.5 14.2 1.5 23.5 15 39 15 39s13.5-15.5 13.5-24.8C28.5 6.8 22.6 1 15 1Z" />
            <circle cx="15" cy="14" r="5" />
          </svg>
        ) : null}
      </div>
    </div>
  );
}

function SpaceDetail({ space, onClose, onBook }) {
  const [panorama, setPanorama] = useState(false);
  const state = bookable(space);

  const panoramaUrl = useMemo(() => {
    const viewer = new URL('/static/panoramas/peabody/pannellum.htm', location.href);
    viewer.hash = `config=${encodeURIComponent(new URL('panorama.json', viewer).href)}`;
    return viewer.href;
  }, []);

  return (
    <Sheet
      title={`${space.room_code} ${space.room_name}`}
      titleEn={space.room_name_en}
      onClose={onClose}
      footer={space.is_bookable === true ? (
        <button type="button" className="button primary" onClick={() => onBook(space)}>
          <Bi zh="借用這個空間" en="Book this space" />
        </button>
      ) : null}
    >
      <dl className="facts">
        <div><dt>類型 Type</dt><dd>{space.space_type}<small lang="en">{TYPES[space.space_type]}</small></dd></div>
        <div><dt>樓層 Floor</dt><dd>{space.floor_code}</dd></div>
        <div><dt>容納人數 Capacity</dt><dd>{space.capacity ?? '未提供'}</dd></div>
        <div><dt>管理單位 Managed by</dt><dd>{space.management_unit || '—'}</dd></div>
        <div><dt>借用 Booking</dt><dd><Badge tone={state.tone}>{state.zh}</Badge></dd></div>
      </dl>
      {space.notes ? <p className="muted">{space.notes}</p> : null}

      {space.photo_ids?.length ? (
        <section>
          <h3><Bi zh="空間照片" en="Space Photos" /></h3>
          <div className="space-photo-grid">
            {space.photo_ids.map((id, index) => {
              const url = `/api/spaces/${space.space_id}/photos/${id}`;
              return (
                <a key={id} href={url} target="_blank" rel="noopener">
                  <img src={url} alt={`${space.room_name} 照片 ${index + 1} / Photo ${index + 1}`} />
                </a>
              );
            })}
          </div>
        </section>
      ) : null}

      <h3><Bi zh={`${space.floor_code} 平面圖`} en="Floor plan — drag to pan" /></h3>
      <FloorMap space={space} />
      {PINS[space.room_code] ? null : (
        <p className="muted">這個空間還沒有設定圖釘位置。<small lang="en">No pin position for this space yet.</small></p>
      )}

      <button type="button" className="button" onClick={() => setPanorama(true)}>
        <Bi zh="查看教室 360° 全景" en="View 360° panorama (demo scene)" />
      </button>

      {panorama ? (
        <Sheet title="360° 全景" titleEn="Demo panorama" onClose={() => setPanorama(false)}>
          <iframe className="panorama" src={panoramaUrl} title="360° 示範全景 demo panorama" allowFullScreen />
          <p className="muted">
            示範全景 · George Peabody Library / Matthew Petroff · CC BY-SA 4.0
          </p>
        </Sheet>
      ) : null}
    </Sheet>
  );
}

export default function Spaces({ onBook }) {
  const [spaces, setSpaces] = useState(null);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [floor, setFloor] = useState('');
  const [type, setType] = useState('');
  const [onlyBookable, setOnlyBookable] = useState(false);
  const [selected, setSelected] = useState(null);

  useEffect(() => {
    api('/api/spaces').then(setSpaces).catch((problem) => setError(problem.message));
  }, []);

  const shown = useMemo(() => {
    const keyword = query.trim().toLowerCase();
    return (spaces || []).filter((space) =>
      (!floor || space.floor_code === floor)
      && (!type || space.space_type === type)
      && (!onlyBookable || space.is_bookable === true)
      && (!keyword || [space.room_code, space.room_name, space.room_name_en]
        .some((text) => (text || '').toLowerCase().includes(keyword))));
  }, [spaces, query, floor, type, onlyBookable]);

  return (
    <>
      <div className="filters">
        <input
          type="search"
          placeholder="搜尋空間編號或名稱 Search rooms"
          aria-label="搜尋空間 Search rooms"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <div className="chips" role="group" aria-label="樓層 Floor">
          <button type="button" className={floor === '' ? 'on' : ''} onClick={() => setFloor('')}>全部</button>
          {FLOORS.map((code) => (
            <button key={code} type="button" className={floor === code ? 'on' : ''} onClick={() => setFloor(code)}>
              {code}
            </button>
          ))}
        </div>
        <div className="filter-row">
          <select value={type} onChange={(event) => setType(event.target.value)} aria-label="空間類型 Space type">
            <option value="">全部類型 All types</option>
            {Object.entries(TYPES).map(([zh, en]) => <option key={zh} value={zh}>{zh} {en}</option>)}
          </select>
          <label className="check">
            <input type="checkbox" checked={onlyBookable} onChange={(event) => setOnlyBookable(event.target.checked)} />
            只看可借用
          </label>
        </div>
      </div>

      <Message text={error} />
      {spaces === null && !error ? <Loading /> : null}
      {spaces !== null ? (
        <p className="count">共 {shown.length} 個空間 <small lang="en">{shown.length} spaces</small></p>
      ) : null}
      {spaces !== null && shown.length === 0 ? (
        <Empty zh="沒有符合條件的空間" en="No spaces match these filters." />
      ) : null}

      <ul className="list">
        {shown.map((space) => {
          const state = bookable(space);
          return (
            <li key={space.space_id}>
              <button type="button" className="card row" onClick={() => setSelected(space)}>
                <span className="room-code">{space.room_code}</span>
                <span className="row-main">
                  <strong>{space.room_name}</strong>
                  {space.room_name_en ? <small lang="en">{space.room_name_en}</small> : null}
                  <span className="meta">
                    {space.floor_code} · {space.space_type}
                    {space.capacity ? ` · ${space.capacity} 人` : ''}
                  </span>
                </span>
                <Badge tone={state.tone}>{state.zh}</Badge>
              </button>
            </li>
          );
        })}
      </ul>

      {selected ? (
        <SpaceDetail
          space={selected}
          onClose={() => setSelected(null)}
          onBook={(space) => { setSelected(null); onBook(space); }}
        />
      ) : null}
    </>
  );
}
