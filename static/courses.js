// 每門課是「每週固定時段」：weekday 1 = 星期一 … 7 = 星期日（和暨大課表時間代碼的數字一樣）
// 時間另訂的課，weekday、start_time、end_time 都是 null
const WEEKDAY_NAMES = ['', '一', '二', '三', '四', '五', '六', '日'];

// 學校節次表（表單與週課表共用）。要新增節次，只要在這裡加一行
const PERIODS = [
  { code: 'a', start: '08:10', end: '09:00' },
  { code: 'b', start: '09:10', end: '10:00' },
  { code: 'c', start: '10:10', end: '11:00' },
  { code: 'd', start: '11:10', end: '12:00' },
  { code: 'z', start: '12:10', end: '13:00' },
  { code: 'e', start: '13:30', end: '14:20' },
  { code: 'f', start: '14:30', end: '15:20' },
  { code: 'g', start: '15:30', end: '16:20' },
];

const state = {
  user: null,       // 目前登入的使用者 { id, username, name, role, department, ... }
  allCourses: [],   // 所有課程（週課表用；老師也看得到別人的課）
  courses: [],      // 下方清單上的課程（老師只有自己教的課）
  editingId: null,  // 正在編輯的課程編號；null 表示新增模式
  dragInfo: null,   // 拖曳中的課程 { course, offset }；offset = 抓的是這堂課的第幾節
};

const $ = (id) => document.getElementById(id);




// 沒登入（或登入已過期）：轉到登入頁，登入後再回到這一頁
function goToLogin() {
  location.href = `/login?next=${encodeURIComponent(location.pathname + location.search)}`;
}

async function api(url, options = {}) {
  const headers = { ...(options.headers || {}) };
  if (options.body) headers['Content-Type'] = 'application/json';

  // 登入狀態存在 cookie，瀏覽器會自動帶上
  const response = await fetch(url, { ...options, headers });
  if (response.status === 401) {
    goToLogin();
    throw new Error('請先登入');
  }
  if (!response.ok) {
    let message = `發生錯誤（HTTP ${response.status}）`;
    try {
      const data = await response.json();
      if (typeof data.detail === 'string') message = data.detail;
      else if (Array.isArray(data.detail)) message = '輸入資料格式不正確，請檢查每個欄位';
    } catch {

    }
    throw new Error(message);
  }
  return response.status === 204 ? null : response.json();
}


function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
}

function showMessage(text, isError = false) {
  const box = $('message');
  box.textContent = text;
  box.className = isError ? 'message error' : 'message';
  box.hidden = !text;
}



// "09:10:00" → "09:10"；時間另訂（null）→ ""
const hhmm = (time) => (time ? time.slice(0, 5) : '');

// 時間另訂的課沒有星期和時間
const isTba = (course) => course.weekday === null;

function findPeriod(time, key) {
  return PERIODS.findIndex((p) => p[key] === hhmm(time));
}

// 課程佔的節次範圍 { first, last }（PERIODS 的索引）；時間沒有對齊節次時回傳 null
function periodRange(course) {
  const first = findPeriod(course.start_time, 'start');
  const last = findPeriod(course.end_time, 'end');
  return first < 0 || last < 0 ? null : { first, last };
}

// 節次代碼，例如 "b–d"；只有一節時是 "b"
function codesText(first, last) {
  return first === last ? PERIODS[first].code : `${PERIODS[first].code}–${PERIODS[last].code}`;
}

// 節次（時間），例如「b–d 節（09:10–12:00）」
function periodLabel(course) {
  const time = `${hhmm(course.start_time)}–${hhmm(course.end_time)}`;
  const range = periodRange(course);
  return range ? `${codesText(range.first, range.last)} 節（${time}）` : time;
}

// 上課時間，例如「星期一 b–d 節（09:10–12:00）」
function scheduleLabel(course) {
  return isTba(course) ? '時間另訂' : `星期${WEEKDAY_NAMES[course.weekday]} ${periodLabel(course)}`;
}


function fillScheduleOptions() {
  const periods = PERIODS.map((p, index) =>
    `<option value="${index}">${p.code} 節（${p.start}–${p.end}）</option>`
  ).join('');
  $('startPeriod').innerHTML = '<option value="">請選擇</option>' + periods;
  $('endPeriod').innerHTML = '<option value="">請選擇</option>' + periods;

  const weekdays = [1, 2, 3, 4, 5, 6, 7].map((w) =>
    `<option value="${w}">星期${WEEKDAY_NAMES[w]}</option>`
  ).join('');
  $('weekday').innerHTML = '<option value="">請選擇</option>' + weekdays +
    '<option value="tba">時間另訂</option>';
}

// 選「時間另訂」時不用選節次
function updatePeriodFields() {
  const tba = $('weekday').value === 'tba';
  ['startPeriod', 'endPeriod'].forEach((id) => {
    $(id).disabled = tba;
    $(id).required = !tba;
    if (tba) $(id).value = '';
  });
}

// 開課系所的建議清單：已經有的系所，老師再加上自己的系所
function fillDepartmentOptions() {
  const names = new Set(state.allCourses.map((c) => c.department));
  if (state.user.role === 'teacher' && state.user.department) names.add(state.user.department);
  $('departmentOptions').innerHTML = [...names].sort()
    .map((name) => `<option value="${esc(name)}"></option>`).join('');
}

// 新增課程時預設的開課系所：老師是自己的系所，管理員留空
function defaultDepartment() {
  return state.user.role === 'teacher' ? (state.user.department || '') : '';
}



// 讀取目前登入的使用者（頁首的帳號名稱由共用的 site-header.js 顯示）
async function loadCurrentUser() {
  state.user = await api('/api/me'); // 沒登入時 api() 會轉到登入頁
}


async function loadSpaceOptions() {
  const spaces = await api('/api/spaces');
  const options = spaces.map((s) =>
    `<option value="${s.space_id}">${esc(s.room_code)} ${esc(s.room_name)}` +
    `${s.capacity ? `（${s.capacity} 人）` : ''}</option>`
  ).join('');
  $('space').innerHTML = '<option value="">（未指定）</option>' + options;
  $('filterSpace').innerHTML = '<option value="">全部教室</option>' + options; // 週課表篩選
}

async function loadTeacherOptions() {
  const teachers = await api('/api/teachers');
  const options = teachers.map((t) =>
    `<option value="${t.id}">${esc(t.name)}</option>`
  ).join('');
  $('teacher').innerHTML = '<option value="">（尚未指派）</option>' + options;
  // 週課表篩選：多一個「尚未指派」選項
  $('filterTeacher').innerHTML = '<option value="">全部老師</option>' + options +
    '<option value="none">（尚未指派）</option>';
}



// 依身分決定要顯示哪些區塊
function renderLayout() {
  const user = state.user;
  $('workspace').hidden = false;

  const canEdit = user.role !== 'student';
  $('editorCard').hidden = !canEdit;
  $('studentHint').hidden = canEdit;
  $('teacherField').hidden = user.role !== 'admin';
  $('conflictCard').hidden = user.role !== 'admin';
  $('dragHint').hidden = user.role !== 'admin';
  $('listTitle').textContent = user.role === 'teacher' ? '我的課程' : '所有課程';
}



// 載入所有課程：週課表顯示全部，下方清單老師只列自己教的課
async function loadCourses() {
  state.allCourses = await api('/api/courses');
  state.courses = state.user.role === 'teacher'
    ? state.allCourses.filter((c) => c.teacher_id === state.user.id)
    : state.allCourses;
  renderCourses();
  renderCalendar();
  fillDepartmentOptions();
}

function renderCourses() {
  const canEdit = state.user.role !== 'student';
  $('courseCount').textContent = `共 ${state.courses.length} 門課`;
  $('emptyHint').hidden = state.courses.length > 0;
  $('actionsHead').hidden = !canEdit;

  $('courseRows').innerHTML = state.courses.map((c) => `
    <tr class="${c.course_id === state.editingId ? 'editing' : ''}">
      <td>${scheduleLabel(c)}</td>
      <td>${esc(c.course_name)}</td>
      <td>${esc(c.department)}</td>
      <td>${c.credits}</td>
      <td>${c.teacher_name ? esc(c.teacher_name) : '<span class="muted">尚未指派</span>'}</td>
      <td>${c.room_code ? esc(`${c.room_code} ${c.room_name}`) : '<span class="muted">未指定</span>'}</td>
      <td>${esc(c.notes)}</td>
      ${canEdit ? `
      <td class="row-actions">
        <button type="button" data-edit="${c.course_id}">編輯</button>
        <button type="button" class="danger" data-delete="${c.course_id}">刪除</button>
      </td>` : ''}
    </tr>`).join('');
}



// 重新載入課程清單和週課表（進入頁面、新增、修改、刪除、拖曳後呼叫）
async function refreshAll() {
  const tasks = [loadCourses()];
  if (state.user.role === 'admin') tasks.push(loadConflicts()); // 衝堂清單只有管理員有
  await Promise.all(tasks);
}

// 衝堂清單表格裡的一堂課：課程名稱，下面一行是節次、老師、教室
function conflictCourseText(c) {
  return `
    <strong>${esc(c.course_name)}</strong><br>
    <span class="muted">${periodLabel(c)}・${c.teacher_name ? esc(c.teacher_name) : '尚未指派'}・${c.room_code ? esc(c.room_code) : '未指定教室'}</span>`;
}

// 載入所有衝堂組合（限管理員）
async function loadConflicts() {
  const conflicts = await api('/api/courses/conflicts');
  $('conflictCount').textContent = `共 ${conflicts.length} 組`;
  $('noConflictHint').hidden = conflicts.length > 0;
  $('conflictRows').innerHTML = conflicts.map((x) => `
    <tr>
      <td>星期${WEEKDAY_NAMES[x.first.weekday]}</td>
      <td>
        ${x.same_room ? '<span class="conflict-tag">同教室</span>' : ''}
        ${x.same_teacher ? '<span class="conflict-tag">同老師</span>' : ''}
      </td>
      <td>${conflictCourseText(x.first)}</td>
      <td>${conflictCourseText(x.second)}</td>
    </tr>`).join('');
}

// 找出有衝堂的課程編號：同一個星期幾、時間重疊，而且同教室或同老師（規則和後端一樣）
// 時間另訂的課不會衝堂
function findConflictIds(courses) {
  const ids = new Set();
  courses.forEach((a, i) => {
    courses.slice(i + 1).forEach((b) => {
      const overlap = a.weekday !== null && a.weekday === b.weekday
        && a.start_time < b.end_time && b.start_time < a.end_time;
      const sameRoom = a.space_id !== null && a.space_id === b.space_id;
      const sameTeacher = a.teacher_id !== null && a.teacher_id === b.teacher_id;
      if (overlap && (sameRoom || sameTeacher)) {
        ids.add(a.course_id);
        ids.add(b.course_id);
      }
    });
  });
  return ids;
}

// 課程方塊：課程名稱、老師、教室；衝堂的課程顯示成紅色
// dragPeriod 不是 null 時（管理員），方塊可以拖曳，並記住它在第幾節那一格
function courseChip(c, isConflict = false, dragPeriod = null) {
  const draggable = dragPeriod !== null;
  return `
    <div class="chip${isConflict ? ' conflict' : ''}${draggable ? ' draggable' : ''}"
      ${draggable ? `draggable="true" data-course-id="${c.course_id}" data-period="${dragPeriod}"` : ''}>
      <strong>${esc(c.course_name)}</strong>
      <span>${c.teacher_name ? esc(c.teacher_name) : '尚未指派'}</span>
      <span>${c.room_code ? esc(c.room_code) : '未指定教室'}</span>
      ${isConflict ? '<span>⚠ 衝堂</span>' : ''}
    </div>`;
}

// 依週課表上方的教室、老師篩選條件，過濾課程
function filteredCourses() {
  const space = $('filterSpace').value;
  const teacher = $('filterTeacher').value;
  return state.allCourses.filter((c) =>
    (!space || String(c.space_id) === space) &&
    (!teacher || (teacher === 'none' ? c.teacher_id === null : String(c.teacher_id) === teacher))
  );
}

// 週課表的欄：星期一～五，有週末的課才加上星期六、日
function calendarWeekdays() {
  const hasWeekend = state.allCourses.some((c) => c.weekday >= 6);
  return hasWeekend ? [1, 2, 3, 4, 5, 6, 7] : [1, 2, 3, 4, 5];
}

// 畫出週課表：每一列是一個節次，每一欄是星期幾；課程跨幾節就出現在幾格
function renderCalendar() {
  const visible = filteredCourses(); // 套用教室、老師篩選
  // 用「全部課程」判斷衝堂，就算對方被篩選掉，這堂課還是會標示衝堂
  const conflictIds = findConflictIds(state.allCourses);
  const canDrag = state.user.role === 'admin'; // 只有管理員可以拖曳
  const weekdays = calendarWeekdays();
  const today = ((new Date().getDay() + 6) % 7) + 1; // 今天是星期幾（1～7），標示出來

  $('calendarHead').innerHTML = `
    <tr>
      <th class="period">節次＼星期</th>
      ${weekdays.map((w) => `<th class="${w === today ? 'today' : ''}">星期${WEEKDAY_NAMES[w]}</th>`).join('')}
    </tr>`;

  $('calendarBody').innerHTML = PERIODS.map((p, periodIndex) => `
    <tr>
      <th class="period">${p.code}<small>${p.start}–${p.end}</small></th>
      ${weekdays.map((w) => {
        const inCell = visible.filter((c) => c.weekday === w
          && hhmm(c.start_time) < p.end && p.start < hhmm(c.end_time));
        const chips = inCell.map((c) =>
          courseChip(c, conflictIds.has(c.course_id), canDrag ? periodIndex : null)).join('');
        // 每一格記住自己的星期和節次，放下課程時用來計算新的位置
        return `<td data-weekday="${w}" data-period="${periodIndex}">${chips}</td>`;
      }).join('')}
    </tr>`).join('');

  // 時間另訂的課沒有固定時段，放在週課表下方
  const tbaCourses = visible.filter(isTba);
  $('tbaList').innerHTML = tbaCourses.map((c) => courseChip(c)).join('');
  $('tbaEmpty').hidden = tbaCourses.length > 0;
}

// ---------- 拖曳（管理員） ----------

// 把課程移到星期 newWeekday 的 dropPeriod 那一格；節數不變
async function moveCourse({ course, offset }, newWeekday, dropPeriod) {
  const range = periodRange(course);
  if (!range) {
    showMessage('這堂課的時間沒有對齊節次，請用「編輯」修改', true);
    return;
  }
  // 例如抓著 b～d 的第 2 節（offset = 1）放到 e，新的開始節次就是 d
  const newFirst = dropPeriod - offset;
  const newLast = newFirst + (range.last - range.first);
  if (newFirst < 0 || newLast >= PERIODS.length) {
    showMessage(`超出可排課的節次範圍（${PERIODS[0].code}～${PERIODS[PERIODS.length - 1].code}）`, true);
    return;
  }
  if (newWeekday === course.weekday && newFirst === range.first) return; // 放回原位，不用更新

  try {
    await api(`/api/courses/${course.course_id}/schedule`, {
      method: 'PATCH',
      body: JSON.stringify({
        weekday: newWeekday,
        start_time: PERIODS[newFirst].start,
        end_time: PERIODS[newLast].end,
      }),
    });
    if (state.editingId === course.course_id) resetForm(); // 表單裡的舊資料已經過時
    await refreshAll();
    showMessage(`已將「${course.course_name}」移到星期${WEEKDAY_NAMES[newWeekday]} ${codesText(newFirst, newLast)} 節`);
  } catch (error) {
    showMessage(error.message, true);
  }
}

function readForm() {
  const tba = $('weekday').value === 'tba';
  return {
    course_name: $('courseName').value.trim(),
    department: $('department').value.trim(),
    credits: Number($('credits').value),
    weekday: tba ? null : Number($('weekday').value),
    start_time: tba ? null : PERIODS[$('startPeriod').value].start,
    end_time: tba ? null : PERIODS[$('endPeriod').value].end,
    space_id: $('space').value ? Number($('space').value) : null,
    teacher_id: $('teacher').value ? Number($('teacher').value) : null, // 老師身分時後端會忽略
    notes: $('notes').value.trim() || null,
  };
}

function startEdit(course) {
  state.editingId = course.course_id;
  $('courseName').value = course.course_name;
  $('department').value = course.department;
  $('credits').value = course.credits;
  $('weekday').value = isTba(course) ? 'tba' : String(course.weekday);
  updatePeriodFields();
  if (!isTba(course)) {
    const range = periodRange(course);
    $('startPeriod').value = range ? String(range.first) : '';
    $('endPeriod').value = range ? String(range.last) : '';
    if (!range) showMessage('這堂課的時間沒有對齊節次，請重新選擇開始與結束節次', true);
  }
  $('space').value = course.space_id ?? '';
  $('teacher').value = course.teacher_id ?? '';
  $('notes').value = course.notes ?? '';
  $('formTitle').textContent = `編輯課程：${course.course_name}`;
  $('submitButton').textContent = '儲存修改';
  $('cancelButton').hidden = false;
  renderCourses();
  $('editorCard').scrollIntoView({ behavior: 'smooth' });
}

function resetForm() {
  state.editingId = null;
  $('courseForm').reset();
  $('department').value = defaultDepartment();
  updatePeriodFields();
  $('formTitle').textContent = '新增課程';
  $('submitButton').textContent = '新增課程';
  $('cancelButton').hidden = true;
}

async function saveCourse(event) {
  event.preventDefault();
  const tba = $('weekday').value === 'tba';
  if (!tba && Number($('endPeriod').value) < Number($('startPeriod').value)) {
    showMessage('結束節次不能早於開始節次', true);
    return;
  }
  const editingId = state.editingId;
  try {
    await api(editingId ? `/api/courses/${editingId}` : '/api/courses', {
      method: editingId ? 'PUT' : 'POST',
      body: JSON.stringify(readForm()),
    });
    resetForm();
    await refreshAll();
    showMessage(editingId ? '課程已更新' : '課程已新增');
  } catch (error) {
    showMessage(error.message, true);
  }
}

async function deleteCourse(course) {
  if (!confirm(`確定刪除「${course.course_name}」？`)) return;
  try {
    await api(`/api/courses/${course.course_id}`, { method: 'DELETE' });
    if (state.editingId === course.course_id) resetForm();
    await refreshAll();
    showMessage('課程已刪除');
  } catch (error) {
    showMessage(error.message, true);
  }
}


$('courseForm').addEventListener('submit', saveCourse);
$('weekday').addEventListener('change', updatePeriodFields);
$('filterSpace').addEventListener('change', renderCalendar);
$('filterTeacher').addEventListener('change', renderCalendar);

// 週課表拖曳：事件綁在 calendarBody 上，週課表重畫後也不用重新綁定
$('calendarBody').addEventListener('dragstart', (event) => {
  const chip = event.target.closest('.chip.draggable');
  if (!chip) return;
  const course = state.allCourses.find((c) => c.course_id === Number(chip.dataset.courseId));
  if (!course) return;
  // offset：抓的這一格是這堂課的第幾節（從 0 開始）
  state.dragInfo = { course, offset: Number(chip.dataset.period) - findPeriod(course.start_time, 'start') };
  event.dataTransfer.effectAllowed = 'move';
  event.dataTransfer.setData('text/plain', String(course.course_id));
  chip.classList.add('dragging');
});

$('calendarBody').addEventListener('dragover', (event) => {
  const cell = event.target.closest('td');
  if (!state.dragInfo || !cell) return;
  event.preventDefault(); // 允許放下
  event.dataTransfer.dropEffect = 'move';
  document.querySelectorAll('.drop-target').forEach((el) => {
    if (el !== cell) el.classList.remove('drop-target');
  });
  cell.classList.add('drop-target');
});

$('calendarBody').addEventListener('drop', (event) => {
  const cell = event.target.closest('td');
  if (!state.dragInfo || !cell) return;
  event.preventDefault();
  const info = state.dragInfo;
  state.dragInfo = null;
  cell.classList.remove('drop-target');
  moveCourse(info, Number(cell.dataset.weekday), Number(cell.dataset.period));
});

$('calendarBody').addEventListener('dragend', () => {
  state.dragInfo = null;
  document.querySelectorAll('.dragging, .drop-target').forEach((el) => {
    el.classList.remove('dragging', 'drop-target');
  });
});

$('cancelButton').addEventListener('click', () => {
  resetForm();
  renderCourses();
});


$('courseRows').addEventListener('click', (event) => {
  const button = event.target.closest('button');
  if (!button) return;
  const id = Number(button.dataset.edit || button.dataset.delete);
  const course = state.courses.find((c) => c.course_id === id);
  if (!course) return;
  if (button.dataset.edit) startEdit(course);
  else deleteCourse(course);
});



(async function init() {
  fillScheduleOptions();
  try {
    await loadCurrentUser();
    renderLayout();
    resetForm(); // 老師的開課系所預設帶入自己的系所
    // 管理員的表單和所有人的週課表篩選都需要教室、老師名單
    await Promise.all([loadSpaceOptions(), loadTeacherOptions()]);
    await refreshAll();
  } catch (error) {
    showMessage(error.message, true);
  }
})();
