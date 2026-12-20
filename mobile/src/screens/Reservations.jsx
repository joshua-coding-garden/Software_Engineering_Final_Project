import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { api, postForm } from '../api.js';
import { Badge, Bi, Empty, Loading, Message, Sheet, hhmm } from '../ui.jsx';

const STATUS_TONE = {
  待申請: 'neutral', 已申請: 'wait', 審核中: 'wait', 審核通過: 'ok', 已借出: 'ok', 已歸還: 'off', 退件: 'bad',
};
const STATUS_EN = {
  待申請: 'Draft', 已申請: 'Submitted', 審核中: 'In review', 審核通過: 'Approved',
  已借出: 'Borrowed', 已歸還: 'Returned', 退件: 'Rejected',
};
// 後端轉址帶回來的結果代碼（modules/reservations/controller.py 的 SUCCESS_MESSAGES、ERROR_MESSAGES）
const SUCCESS = {
  created: '新增借用申請成功\nReservation created.',
  draft: '草稿儲存成功\nDraft saved.',
  deleted: '借用申請刪除成功\nReservation deleted.',
  submitted: '借用申請送出成功\nReservation submitted.',
};
const FAILURE = {
  expired: '借用時間已經過去，請重新選擇時間。\nThe reservation time has passed.',
  delete_failed: '此申請無法刪除，請確認申請狀態。\nThis reservation cannot be deleted.',
  submit_failed: '此草稿無法送出，請確認申請狀態。\nThis draft cannot be submitted.',
  space_unavailable: '此空間目前未開放借用。\nThis space is not open for booking.',
  time_conflict: '此教室在該時段已有其他預約。\nThis room is already reserved at that time.',
  course_conflict: '此教室在該時段有課程。\nThis room has a class at that time.',
  item_unavailable: '草稿裡有已停用或數量不夠的物品，請到桌面版編輯。\nSome equipment is unavailable.',
  db_failed: '資料庫操作失敗，請稍後再試。\nA database error occurred.',
};
const ROLES = ['學生', '教師', '行政人員'];
// 借教室一定要借的物品（和 modules/reservations/controller.py 的 REQUIRED_ITEM_NAMES 一樣）：一律勾選、不能取消
const REQUIRED_ITEM_NAMES = ['鑰匙'];
const isRequired = (item) => REQUIRED_ITEM_NAMES.includes(item.item_name);

function tomorrow() {
  const date = new Date(Date.now() + 86400000);
  const pad = (number) => String(number).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function NewReservation({ presetSpace, onClose, onDone, onExpired }) {
  const [options, setOptions] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [availability, setAvailability] = useState({});
  const [picked, setPicked] = useState({}); // { 物品編號: 數量 }
  const [form, setForm] = useState({
    space_id: presetSpace ? String(presetSpace.space_id) : '',
    reserve_date: tomorrow(),
    start_time: '18:30',
    end_time: '20:20',
    event_name: '',
    event_host: '',
    participants: '',
    participant_count: '10',
    description: '',
    applicant_role: '學生',
    applicant_name: '',
    applicant_department: '',
    applicant_email: '',
    applicant_phone: '',
  });

  const set = (name) => (event) => setForm((current) => ({ ...current, [name]: event.target.value }));

  useEffect(() => {
    api('/reservations/api/options')
      .then((data) => {
        setOptions(data);
        setForm((current) => ({
          ...current,
          applicant_role: ROLES.includes(data.user.role) ? data.user.role : current.applicant_role,
          applicant_name: data.user.name || '',
          applicant_department: data.user.department || '',
          applicant_email: data.user.email || '',
          applicant_phone: data.user.phone || '',
        }));
      })
      .catch((problem) => (problem.status === 401 ? onExpired() : setError(problem.message)));
  }, [onExpired]);

  // 選好日期和時段後，查每個有數量的物品還剩幾個
  useEffect(() => {
    const { reserve_date, start_time, end_time } = form;
    if (!reserve_date || !start_time || !end_time) return;
    let cancelled = false;
    const query = new URLSearchParams({ reserve_date, start_time, end_time });
    api(`/reservations/api/items/availability?${query}`)
      .then((data) => {
        if (!cancelled) setAvailability(Object.fromEntries(data.items.map((item) => [item.id, item.available])));
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [form.reserve_date, form.start_time, form.end_time]);

  const spaces = useMemo(
    () => (options?.spaces || []).filter((space) => space.is_active && space.is_bookable === true),
    [options],
  );
  const items = useMemo(
    () => (options?.items || []).filter((item) => item.is_active && item.quantity !== 0),
    [options],
  );

  const toggle = (item) => setPicked((current) => {
    const next = { ...current };
    if (item.id in next) delete next[item.id];
    else next[item.id] = 1;
    return next;
  });

  const send = async (action) => {
    setBusy(true);
    setError('');
    const params = new URLSearchParams({ ...form, action });
    for (const [id, quantity] of Object.entries(picked)) {
      params.append('item_ids', id);
      params.append(`item_qty_${id}`, String(quantity));
    }
    items.filter((item) => isRequired(item) && !(item.id in picked))
      .forEach((item) => params.append('item_ids', String(item.id)));
    try {
      onDone(await postForm('/reservations/new', params));
    } catch (problem) {
      if (problem.status === 401) onExpired();
      else setError(problem.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet
      title="新增借用申請"
      titleEn="New reservation"
      onClose={onClose}
      footer={options ? (
        <div className="actions grow">
          <button type="submit" form="reservationForm" name="draft" className="button" disabled={busy}>
            <Bi zh="存成草稿" en="Save draft" />
          </button>
          <button type="submit" form="reservationForm" name="submit" className="button primary" disabled={busy}>
            <Bi zh="送出申請" en="Submit" />
          </button>
        </div>
      ) : null}
    >
      {options === null && !error ? <Loading /> : null}
      <Message text={error} />
      {options ? (
        <form
          id="reservationForm"
          className="form"
          onSubmit={(event) => {
            event.preventDefault();
            send(event.nativeEvent.submitter?.name === 'draft' ? 'draft' : 'submit');
          }}
        >
          <fieldset>
            <legend><Bi zh="空間與時間" en="Space and time" /></legend>
            <label className="field">
              <Bi zh="教室或空間" en="Room or space" />
              <select value={form.space_id} onChange={set('space_id')} required>
                <option value="">請選擇 Select…</option>
                {spaces.map((space) => (
                  <option key={space.space_id} value={space.space_id}>
                    {space.room_code} {space.room_name}（{space.floor_code}{space.capacity ? `・${space.capacity} 人` : ''}）
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <Bi zh="借用日期" en="Date" />
              <input type="date" value={form.reserve_date} onChange={set('reserve_date')} required />
            </label>
            <div className="two">
              <label className="field">
                <Bi zh="開始時間" en="Start" />
                <input type="time" value={form.start_time} onChange={set('start_time')} required />
              </label>
              <label className="field">
                <Bi zh="結束時間" en="End" />
                <input type="time" value={form.end_time} onChange={set('end_time')} required />
              </label>
            </div>
          </fieldset>

          <fieldset>
            <legend><Bi zh="活動資訊" en="Event" /></legend>
            <label className="field">
              <Bi zh="活動名稱" en="Event name" />
              <input value={form.event_name} onChange={set('event_name')} maxLength={150} required />
            </label>
            <label className="field">
              <Bi zh="主辦單位" en="Host" />
              <input value={form.event_host} onChange={set('event_host')} maxLength={100} required />
            </label>
            <div className="two">
              <label className="field">
                <Bi zh="參加對象" en="Participants" />
                <input value={form.participants} onChange={set('participants')} maxLength={150} required />
              </label>
              <label className="field">
                <Bi zh="人數" en="Count" />
                <input type="number" inputMode="numeric" min={1} max={1000} value={form.participant_count} onChange={set('participant_count')} required />
              </label>
            </div>
            <label className="field">
              <Bi zh="說明（選填）" en="Description (optional)" />
              <textarea rows={2} value={form.description} onChange={set('description')} />
            </label>
          </fieldset>

          <fieldset>
            <legend><Bi zh="借用物品（鑰匙必借，其他選填）" en="Equipment (key required, others optional)" /></legend>
            <ul className="items">
              {items.map((item) => {
                const left = availability[item.id];
                const limit = item.quantity === null ? null : Math.min(item.quantity, left ?? item.quantity);
                const required = isRequired(item);
                const checked = required || item.id in picked;
                return (
                  <li key={item.id}>
                    <label className="check">
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={required || (limit === 0 && !checked)}
                        onChange={() => toggle(item)}
                      />
                      <span>
                        {item.item_name}
                        <small lang="en"> {item.item_name_en}</small>
                        {item.quantity !== null ? (
                          <small className="meta"> · 剩 {left ?? item.quantity}／{item.quantity}</small>
                        ) : null}
                        {required ? <small className="meta"> · 必借 Required</small> : null}
                      </span>
                    </label>
                    {checked && item.quantity !== null ? (
                      <input
                        type="number"
                        inputMode="numeric"
                        className="qty"
                        aria-label={`${item.item_name} 數量 quantity`}
                        min={1}
                        max={limit || 1}
                        value={picked[item.id]}
                        onChange={(event) => setPicked((current) => ({ ...current, [item.id]: event.target.value }))}
                      />
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </fieldset>

          <fieldset>
            <legend><Bi zh="申請人" en="Applicant" /></legend>
            <div className="two">
              <label className="field">
                <Bi zh="身分" en="Role" />
                <select value={form.applicant_role} onChange={set('applicant_role')} required>
                  {ROLES.map((role) => <option key={role}>{role}</option>)}
                </select>
              </label>
              <label className="field">
                <Bi zh="姓名" en="Name" />
                <input value={form.applicant_name} onChange={set('applicant_name')} maxLength={100} required />
              </label>
            </div>
            <label className="field">
              <Bi zh="系所單位" en="Department" />
              <input value={form.applicant_department} onChange={set('applicant_department')} maxLength={100} required />
            </label>
            <label className="field">
              <Bi zh="電子郵件" en="Email" />
              <input type="email" value={form.applicant_email} onChange={set('applicant_email')} maxLength={150} required />
            </label>
            <label className="field">
              <Bi zh="聯絡電話" en="Phone" />
              <input type="tel" value={form.applicant_phone} onChange={set('applicant_phone')} maxLength={30} required />
            </label>
          </fieldset>
        </form>
      ) : null}
    </Sheet>
  );
}

export default function Reservations({ user, onExpired, presetSpace, clearPreset }) {
  const [records, setRecords] = useState(null);
  const [notice, setNotice] = useState(null);
  const [busy, setBusy] = useState(false);
  const [creating, setCreating] = useState(Boolean(presetSpace));
  const [open, setOpen] = useState(null); // 展開的申請編號
  const [confirming, setConfirming] = useState(null); // 等待確認刪除的申請編號

  const fail = useCallback((problem) => {
    if (problem.status === 401) onExpired();
    else setNotice({ kind: 'error', text: problem.message });
  }, [onExpired]);

  const load = useCallback(async () => {
    try {
      setRecords((await api('/reservations/api/list')).reservations);
    } catch (problem) {
      setRecords((current) => current ?? []);
      fail(problem);
    }
  }, [fail]);

  useEffect(() => { load(); }, [load]);

  const showResult = (code) => {
    if (SUCCESS[code]) setNotice({ kind: 'success', text: SUCCESS[code] });
    else setNotice({ kind: 'error', text: FAILURE[code] || '操作失敗\nSomething went wrong.' });
  };

  const run = async (path) => {
    setBusy(true);
    setNotice(null);
    setConfirming(null);
    try {
      showResult(await postForm(path));
      await load();
    } catch (problem) {
      fail(problem);
    } finally {
      setBusy(false);
    }
  };

  const closeForm = () => {
    setCreating(false);
    clearPreset();
  };

  if (records === null) return <Loading />;

  return (
    <>
      <div className="title-row">
        <h2 className="page-title">我的借用申請 <small lang="en">My Reservations</small></h2>
        <button type="button" className="button small primary" onClick={() => setCreating(true)}>
          ＋ 新增 New
        </button>
      </div>
      {notice ? <Message text={notice.text} kind={notice.kind} /> : null}
      {records.length === 0 ? <Empty zh="還沒有借用申請" en="No reservations yet." /> : null}

      <ul className="list">
        {records.map((record) => {
          const expanded = open === record.id;
          const canChange = record.status === '待申請' || record.status === '已申請';
          return (
            <li key={record.id} className="card reservation">
              <button
                type="button"
                className="row plain"
                aria-expanded={expanded}
                onClick={() => setOpen(expanded ? null : record.id)}
              >
                <span className="row-main">
                  <strong>{record.event_name}</strong>
                  <span className="meta">{record.room_code} {record.room_name} · {record.floor_code}</span>
                  <span className="meta">{record.reserve_date} {hhmm(record.start_time)}–{hhmm(record.end_time)}</span>
                </span>
                <Badge tone={STATUS_TONE[record.display_status] || 'neutral'}>
                  {record.display_status} {STATUS_EN[record.display_status] || ''}
                </Badge>
              </button>

              {expanded ? (
                <div className="details">
                  <dl className="facts">
                    <div><dt>主辦 Host</dt><dd>{record.event_host}</dd></div>
                    <div><dt>對象 Participants</dt><dd>{record.participants}（{record.participant_count} 人）</dd></div>
                    <div><dt>申請人 Applicant</dt><dd>{record.applicant_name || user.name}</dd></div>
                    {record.description ? <div><dt>說明 Notes</dt><dd>{record.description}</dd></div> : null}
                  </dl>
                  {record.review_comment ? <p className="reason">審核意見：{record.review_comment}</p> : null}

                  {confirming === record.id ? (
                    <div className="actions">
                      <span className="muted">確定刪除這筆申請？</span>
                      <button type="button" className="button small" onClick={() => setConfirming(null)}>取消</button>
                      <button type="button" className="button small danger" disabled={busy} onClick={() => run(`/reservations/${record.id}/delete`)}>
                        確定刪除 Delete
                      </button>
                    </div>
                  ) : (
                    <div className="actions">
                      {record.status === '待申請' ? (
                        <button type="button" className="button small primary" disabled={busy} onClick={() => run(`/reservations/${record.id}/submit`)}>
                          送出申請 Submit
                        </button>
                      ) : null}
                      {canChange ? (
                        <>
                          <a className="button small" href={`/reservations/${record.id}/edit`}>編輯（桌面版）Edit</a>
                          <button type="button" className="button small danger" disabled={busy} onClick={() => setConfirming(record.id)}>
                            刪除 Delete
                          </button>
                        </>
                      ) : null}
                      <a className="button small" href={`/reservations/${record.id}/detail`}>完整內容 Details</a>
                    </div>
                  )}
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>

      <p className="muted center">
        <a href="/reservations/schedule">查看教室週表（桌面版）Room schedule</a>
      </p>

      {creating ? (
        <NewReservation
          presetSpace={presetSpace}
          onClose={closeForm}
          onExpired={onExpired}
          onDone={(code) => {
            closeForm();
            showResult(code);
            load();
          }}
        />
      ) : null}
    </>
  );
}
