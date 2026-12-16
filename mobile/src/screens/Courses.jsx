import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../api.js';
import {
  Badge, CategoryTag, Empty, Loading, Message, RoomDot, Segments, WEEKDAYS, WEEKDAYS_EN, categoryClass, hhmm, roomLabel,
} from '../ui.jsx';

const STATUS = {
  approved: { tone: 'ok', zh: '已開課', en: 'Open' },
  pending: { tone: 'wait', zh: '審核中', en: 'Pending' },
  rejected: { tone: 'bad', zh: '退回', en: 'Rejected' },
};

const overlaps = (a, b) =>
  a.weekday !== null && a.weekday === b.weekday
  && a.start_time < b.end_time && b.start_time < a.end_time;

// 依星期分組；時間另訂的課放最後
function groupByDay(courses) {
  const groups = new Map();
  for (const course of courses) {
    const key = course.weekday ?? 0;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(course);
  }
  return [...groups.entries()].sort(([a], [b]) => (a || 99) - (b || 99));
}

function CourseCard({ course, showStatus, children }) {
  const status = STATUS[course.status] || STATUS.pending;
  return (
    // 卡片左邊一條類別顏色；類別標籤放在課名上面
    <li className={`card course ${categoryClass(course.category)} ${course.status === 'rejected' ? 'rejected' : ''}`}>
      <div className="course-time">
        {course.weekday ? (
          <>
            <strong>{hhmm(course.start_time)}</strong>
            <span>{hhmm(course.end_time)}</span>
          </>
        ) : <strong>另訂</strong>}
      </div>
      <div className="row-main">
        <CategoryTag category={course.category} />
        <strong>{course.course_name}</strong>
        {course.course_name_en ? <small lang="en">{course.course_name_en}</small> : null}
        <span className="meta">
          {[course.course_code, `${course.credits} 學分`].filter(Boolean).join(' · ')}
        </span>
        <span className="meta">
          {course.teacher_name || '未指派老師'}
          {' · '}
          {course.room_code ? <><RoomDot spaceId={course.space_id} />{roomLabel(course)}</> : '教室未定'}
          {course.department ? ` · ${course.department}` : ''}
        </span>
        {showStatus ? (
          <span className="badges">
            <Badge tone={status.tone}>{status.zh} {status.en}</Badge>
          </span>
        ) : null}
        {/* 退回時系辦寫的原因直接寫進備註 */}
        {course.status === 'rejected' && course.notes ? (
          <p className="reason">退回原因（備註）：{course.notes}</p>
        ) : null}
        {children}
      </div>
    </li>
  );
}

function DayGroups({ courses, render }) {
  return groupByDay(courses).map(([day, items]) => (
    <section key={day}>
      <h3 className="day">
        {day ? `星期${WEEKDAYS[day]}` : '時間另訂'}
        <small lang="en">{day ? WEEKDAYS_EN[day] : 'Time TBA'}</small>
      </h3>
      <ul className="list">{items.map(render)}</ul>
    </section>
  ));
}

function StudentCourses({ user, courses, enrolled, act, busy }) {
  const [view, setView] = useState('mine');
  const [query, setQuery] = useState('');
  const [ownDepartment, setOwnDepartment] = useState(Boolean(user.department));

  const enrolledIds = useMemo(() => new Set(enrolled.map((course) => course.course_id)), [enrolled]);
  const credits = enrolled.reduce((sum, course) => sum + course.credits, 0);

  const found = useMemo(() => {
    const keyword = query.trim().toLowerCase();
    return courses.filter((course) =>
      (!ownDepartment || course.department === user.department)
      && (!keyword || [course.course_name, course.course_name_en, course.course_code, course.teacher_name]
        .some((text) => (text || '').toLowerCase().includes(keyword))));
  }, [courses, query, ownDepartment, user.department]);

  return (
    <>
      <Segments
        value={view}
        onChange={setView}
        options={[
          { value: 'mine', label: `我的課表（${enrolled.length}）` },
          { value: 'find', label: '找課 Find' },
        ]}
      />

      {view === 'mine' ? (
        <>
          <p className="count">已選 {enrolled.length} 門、共 {credits} 學分 <small lang="en">{credits} credits</small></p>
          {enrolled.length === 0 ? <Empty zh="還沒有選課，到「找課」加選" en="No courses yet. Add some under Find." /> : null}
          <DayGroups
            courses={enrolled}
            render={(course) => (
              <CourseCard key={course.course_id} course={course} showStatus={course.status !== 'approved'}>
                <button type="button" className="button small danger" disabled={busy} onClick={() => act('drop', course)}>
                  退選 Drop
                </button>
              </CourseCard>
            )}
          />
        </>
      ) : (
        <>
          <div className="filters">
            <input
              type="search"
              placeholder="搜尋課名、課號、老師 Search courses"
              aria-label="搜尋課程 Search courses"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
            {user.department ? (
              <label className="check">
                <input type="checkbox" checked={ownDepartment} onChange={(event) => setOwnDepartment(event.target.checked)} />
                只看{user.department}
              </label>
            ) : null}
          </div>
          {found.length === 0 ? <Empty zh="沒有符合的課程" en="No courses found." /> : null}
          <DayGroups
            courses={found}
            render={(course) => {
              const taken = enrolledIds.has(course.course_id);
              const clash = taken ? null : enrolled.find((mine) => overlaps(mine, course));
              return (
                <CourseCard key={course.course_id} course={course}>
                  {taken ? (
                    <button type="button" className="button small danger" disabled={busy} onClick={() => act('drop', course)}>
                      已選 · 退選 Drop
                    </button>
                  ) : clash ? (
                    <p className="reason">和已選的「{clash.course_name}」衝堂</p>
                  ) : (
                    <button type="button" className="button small primary" disabled={busy} onClick={() => act('enroll', course)}>
                      加選 Enroll
                    </button>
                  )}
                </CourseCard>
              );
            }}
          />
        </>
      )}
    </>
  );
}

function StaffCourses({ user, courses, act, busy }) {
  const isAdmin = user.role === 'admin';
  const [filter, setFilter] = useState('all');
  const [rejecting, setRejecting] = useState(null); // 正在寫退回原因的課程編號
  const [comment, setComment] = useState('');

  const pending = courses.filter((course) => course.status === 'pending').length;
  const shown = filter === 'all' ? courses : courses.filter((course) => course.status === filter);

  return (
    <>
      <Segments
        value={filter}
        onChange={setFilter}
        options={[
          { value: 'all', label: `全部（${courses.length}）` },
          { value: 'pending', label: `審核中（${pending}）` },
          { value: 'rejected', label: '退回' },
        ]}
      />
      <p className="muted">
        {isAdmin ? '這裡可以審核開課申請；新增、修改與拖曳排課請用桌面版。' : '這裡列出你的課程；申請開課與修改請用桌面版。'}
        {' '}<a href="/courses">開啟桌面版課程排課 Desktop version</a>
      </p>
      {shown.length === 0 ? <Empty zh="沒有課程" en="No courses." /> : null}
      <DayGroups
        courses={shown}
        render={(course) => (
          <CourseCard key={course.course_id} course={course} showStatus>
            {isAdmin && course.status === 'pending' ? (
              rejecting === course.course_id ? (
                <div className="inline-form">
                  <textarea
                    rows={2}
                    maxLength={500}
                    placeholder="退回原因（必填，會取代這門課的備註）Reason"
                    aria-label="退回原因（會寫進備註）Reason"
                    value={comment}
                    onChange={(event) => setComment(event.target.value)}
                  />
                  <div className="actions">
                    <button type="button" className="button small" onClick={() => setRejecting(null)}>取消</button>
                    <button
                      type="button"
                      className="button small danger"
                      disabled={busy || !comment.trim()}
                      onClick={async () => {
                        if (await act('review', course, { decision: 'rejected', comment })) setRejecting(null);
                      }}
                    >
                      確定退回 Reject
                    </button>
                  </div>
                </div>
              ) : (
                <div className="actions">
                  <button type="button" className="button small primary" disabled={busy} onClick={() => act('review', course, { decision: 'approved' })}>
                    核准 Approve
                  </button>
                  <button type="button" className="button small" disabled={busy} onClick={() => { setRejecting(course.course_id); setComment(''); }}>
                    退回 Reject
                  </button>
                </div>
              )
            ) : null}
          </CourseCard>
        )}
      />
    </>
  );
}

export default function Courses({ user, onExpired }) {
  const isStudent = user.role === 'student';
  const [courses, setCourses] = useState(null);
  const [enrolled, setEnrolled] = useState([]);
  const [notice, setNotice] = useState(null); // { kind, text }
  const [busy, setBusy] = useState(false);

  const fail = useCallback((problem) => {
    if (problem.status === 401) onExpired();
    else setNotice({ kind: 'error', text: problem.message });
  }, [onExpired]);

  const load = useCallback(async () => {
    try {
      const [all, mine] = await Promise.all([
        api('/api/courses'),
        isStudent ? api('/api/enrollments') : Promise.resolve([]),
      ]);
      setCourses(all);
      setEnrolled(mine);
    } catch (problem) {
      setCourses((current) => current ?? []);
      fail(problem);
    }
  }, [isStudent, fail]);

  useEffect(() => { load(); }, [load]);

  // 回傳 true 表示成功
  const act = async (kind, course, data) => {
    setBusy(true);
    setNotice(null);
    try {
      if (kind === 'enroll') {
        await api('/api/enrollments', { method: 'POST', body: { course_id: course.course_id } });
        setNotice({ kind: 'success', text: `已加選「${course.course_name}」\nEnrolled.` });
      } else if (kind === 'drop') {
        await api(`/api/enrollments/${course.course_id}`, { method: 'DELETE' });
        setNotice({ kind: 'success', text: `已退選「${course.course_name}」\nDropped.` });
      } else {
        await api(`/api/courses/${course.course_id}/review`, { method: 'POST', body: data });
        setNotice({
          kind: 'success',
          text: data.decision === 'approved'
            ? `已核准「${course.course_name}」\nApproved.` : `已退回「${course.course_name}」\nRejected.`,
        });
      }
      await load();
      return true;
    } catch (problem) {
      fail(problem);
      return false;
    } finally {
      setBusy(false);
    }
  };

  if (courses === null) return <Loading />;

  return (
    <>
      <h2 className="page-title">課程排課 <small lang="en">Course Scheduling</small></h2>
      {notice ? <Message text={notice.text} kind={notice.kind} /> : null}
      {isStudent
        ? <StudentCourses user={user} courses={courses} enrolled={enrolled} act={act} busy={busy} />
        : <StaffCourses user={user} courses={courses} act={act} busy={busy} />}
    </>
  );
}
