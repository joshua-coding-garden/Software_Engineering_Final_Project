// 帳號管理（限管理員）：審核註冊、編輯帳號、老師邀請碼、系統日誌
const $ = (id) => document.getElementById(id);

const ROLE_NAMES = { admin: '管理員', teacher: '老師', student: '學生' };
const STATUS_NAMES = { pending: '審核中', approved: '已核准', rejected: '未通過' };
const INVITE_STATES = { unused: '未使用', used: '已使用', expired: '已過期' };

let me = null;       // 目前登入的管理員
let users = [];      // 所有帳號
let editing = null;  // 正在編輯的帳號

function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, c => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
}

async function request(url, options = {}) {
  const response = await fetch(url, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });
  if (response.status === 401) {
    location.href = `/login?next=${encodeURIComponent(location.pathname)}`;
    throw new Error('請先登入');
  }
  if (response.status === 204) return null;
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(typeof data.detail === 'string' ? data.detail : '資料格式不正確，請檢查後再送出');
  }
  return data;
}

function showMessage(text, isError = false) {
  const box = $('message');
  box.textContent = text;
  box.classList.toggle('error', isError);
  box.hidden = false;
  box.scrollIntoView({ block: 'nearest' });
}

function formatTime(value) {
  if (!value) return '—';
  const date = new Date(value);
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}/${pad(date.getMonth() + 1)}/${pad(date.getDate())} `
    + `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function statusBadge(user) {
  if (!user.is_active) return '<span class="badge disabled">已停用</span>';
  return `<span class="badge ${user.status}">${STATUS_NAMES[user.status]}</span>`;
}


// ===== 等待審核的註冊 =====

function renderPending() {
  const pending = users.filter(user => user.status === 'pending');
  $('pendingCount').textContent = pending.length ? `共 ${pending.length} 筆` : '';
  if (!pending.length) {
    $('pendingList').innerHTML = '<p class="muted empty">目前沒有等待審核的註冊。</p>';
    return;
  }
  $('pendingList').innerHTML = `
    <div class="table-wrap">
      <table>
        <thead><tr><th>學號／帳號</th><th>姓名</th><th>身分</th><th>系所</th><th>電子郵件</th><th>註冊時間</th><th></th></tr></thead>
        <tbody>${pending.map(user => `
          <tr>
            <td class="nowrap">${esc(user.student_id || user.username)}</td>
            <td class="nowrap">${esc(user.name)}</td>
            <td class="nowrap">${esc(ROLE_NAMES[user.role])}</td>
            <td>${esc(user.department)}</td>
            <td>${esc(user.email)}</td>
            <td class="nowrap">${formatTime(user.created_at)}</td>
            <td class="row-actions">
              <button type="button" data-action="approve" data-id="${user.id}">核准</button>
              <button type="button" class="danger" data-action="reject" data-id="${user.id}">退回</button>
            </td>
          </tr>`).join('')}
        </tbody>
      </table>
    </div>`;
}


// ===== 所有帳號 =====

function matchesFilter(user) {
  const keyword = $('qUser').value.trim().toLowerCase();
  const role = $('qRole').value;
  const status = $('qStatus').value;
  if (role && user.role !== role) return false;
  if (status === 'disabled' && user.is_active) return false;
  if (status && status !== 'disabled' && (user.status !== status || !user.is_active)) return false;
  if (keyword) {
    const text = [user.username, user.name, user.email, user.student_id].join(' ').toLowerCase();
    if (!text.includes(keyword)) return false;
  }
  return true;
}

function renderUsers() {
  const shown = users.filter(matchesFilter);
  $('userCount').textContent = `顯示 ${shown.length} / ${users.length} 個帳號`;
  $('userRows').innerHTML = shown.length
    ? shown.map(user => `
      <tr>
        <td class="nowrap">${esc(user.username)}${user.id === me.id ? '（你）' : ''}</td>
        <td class="nowrap">${esc(user.name)}</td>
        <td class="nowrap">${esc(ROLE_NAMES[user.role])}</td>
        <td>${esc(user.department)}</td>
        <td>${esc(user.email || '—')}</td>
        <td class="nowrap">${esc(user.student_id || '—')}</td>
        <td>${statusBadge(user)}</td>
        <td class="row-actions"><button type="button" class="secondary" data-action="edit" data-id="${user.id}">編輯</button></td>
      </tr>`).join('')
    : '<tr><td colspan="8" class="muted empty">沒有符合條件的帳號。</td></tr>';
}

async function loadUsers() {
  users = await request('/api/admin/users');
  renderPending();
  renderUsers();
}

async function updateUser(id, changes) {
  return request(`/api/admin/users/${id}`, { method: 'PATCH', body: JSON.stringify(changes) });
}

async function reviewRegistration(id, approve) {
  const user = users.find(item => item.id === id);
  if (!approve && !confirm(`確定要退回「${user.name}」的註冊申請嗎？退回後對方不能登入。`)) return;
  try {
    await updateUser(id, { status: approve ? 'approved' : 'rejected' });
    showMessage(approve ? `已核准「${user.name}」，對方現在可以登入了。` : `已退回「${user.name}」的註冊申請。`);
    await Promise.all([loadUsers(), loadLogs()]);
  } catch (error) {
    showMessage(error.message, true);
  }
}


// ===== 編輯帳號 =====

function openEdit(id) {
  editing = users.find(user => user.id === id);
  const isSelf = editing.id === me.id;
  $('editUsername').textContent = editing.username;
  $('editName').value = editing.name;
  $('editRole').value = editing.role;
  $('editDepartment').value = editing.department;
  $('editStudentId').value = editing.student_id || '';
  $('editEmail').value = editing.email || '';
  $('editPhone').value = editing.phone || '';
  $('editStatus').value = editing.status;
  $('editActive').value = String(editing.is_active);
  $('editPassword').value = '';
  ['editRole', 'editStatus', 'editActive'].forEach(field => { $(field).disabled = isSelf; });
  $('editSelfNote').hidden = !isSelf;
  $('editError').hidden = true;
  $('editDialog').showModal();
}

$('editForm').addEventListener('submit', async (event) => {
  event.preventDefault();
  const changes = {
    name: $('editName').value.trim(),
    department: $('editDepartment').value.trim(),
    student_id: $('editStudentId').value.trim(),
    email: $('editEmail').value.trim(),
    phone: $('editPhone').value.trim(),
  };
  if (editing.id !== me.id) {
    changes.role = $('editRole').value;
    changes.status = $('editStatus').value;
    changes.is_active = $('editActive').value === 'true';
  }
  const password = $('editPassword').value;
  if (password) changes.password = password;

  if (!changes.name) {
    $('editError').textContent = '姓名不能空白';
    $('editError').hidden = false;
    return;
  }
  if (password && password.length < 6) {
    $('editError').textContent = '密碼至少要 6 個字元';
    $('editError').hidden = false;
    return;
  }

  $('editSave').disabled = true;
  try {
    await updateUser(editing.id, changes);
    $('editDialog').close();
    showMessage(`已儲存「${changes.name}」的帳號資料${password ? '，密碼已重設' : ''}。`);
    await Promise.all([loadUsers(), loadLogs()]);
  } catch (error) {
    $('editError').textContent = error.message;
    $('editError').hidden = false;
  } finally {
    $('editSave').disabled = false;
  }
});

$('editCancel').addEventListener('click', () => $('editDialog').close());


// ===== 老師邀請碼 =====

async function loadInvites() {
  const invites = await request('/api/admin/invite-codes');
  $('inviteRows').innerHTML = invites.length
    ? invites.map(invite => `
      <tr>
        <td class="nowrap"><code class="invite-code">${esc(invite.code)}</code></td>
        <td>${esc(invite.note || '—')}</td>
        <td><span class="badge ${invite.state}">${INVITE_STATES[invite.state]}</span></td>
        <td class="nowrap">${formatTime(invite.expires_at)}</td>
        <td class="nowrap">${invite.used_by_name ? `${esc(invite.used_by_name)}（${esc(invite.used_by_username)}）` : '—'}</td>
        <td class="nowrap">${formatTime(invite.created_at)}</td>
        <td class="row-actions">
          ${invite.state === 'unused' ? `<button type="button" class="secondary" data-action="copy" data-code="${esc(invite.code)}">複製</button>` : ''}
          ${invite.state !== 'used' ? `<button type="button" class="danger" data-action="delete-invite" data-code="${esc(invite.code)}">刪除</button>` : ''}
        </td>
      </tr>`).join('')
    : '<tr><td colspan="7" class="muted empty">還沒有產生過邀請碼。</td></tr>';
}

$('inviteForm').addEventListener('submit', async (event) => {
  event.preventDefault();
  const days = Number($('inviteDays').value);
  if (!Number.isInteger(days) || days < 1 || days > 90) {
    showMessage('有效天數要是 1 到 90 天', true);
    return;
  }
  try {
    const invite = await request('/api/admin/invite-codes', {
      method: 'POST',
      body: JSON.stringify({ note: $('inviteNote').value.trim() || null, days }),
    });
    $('inviteNote').value = '';
    showMessage(`已產生邀請碼 ${invite.code}，${days} 天內有效。把它交給老師，註冊時輸入即可。`);
    await Promise.all([loadInvites(), loadLogs()]);
  } catch (error) {
    showMessage(error.message, true);
  }
});

async function deleteInvite(code) {
  if (!confirm(`確定要刪除邀請碼 ${code} 嗎？刪除後這組碼就不能用來註冊。`)) return;
  try {
    await request(`/api/admin/invite-codes/${encodeURIComponent(code)}`, { method: 'DELETE' });
    showMessage(`已刪除邀請碼 ${code}。`);
    await Promise.all([loadInvites(), loadLogs()]);
  } catch (error) {
    showMessage(error.message, true);
  }
}

async function copyInvite(code) {
  try {
    await navigator.clipboard.writeText(code);
    showMessage(`已複製邀請碼 ${code}。`);
  } catch {
    showMessage(`無法自動複製，請手動複製：${code}`, true);
  }
}


// ===== 系統日誌 =====

async function loadLogs() {
  const lines = await request('/api/admin/logs?limit=200');
  $('logBox').textContent = lines.length ? lines.join('\n') : '目前還沒有日誌。';
}

$('reloadLogs').addEventListener('click', () => loadLogs().catch(error => showMessage(error.message, true)));


// ===== 按鈕（表格是動態產生的，統一在這裡處理）=====

document.addEventListener('click', (event) => {
  const button = event.target.closest('button[data-action]');
  if (!button) return;
  const id = Number(button.dataset.id);
  switch (button.dataset.action) {
    case 'approve': reviewRegistration(id, true); break;
    case 'reject': reviewRegistration(id, false); break;
    case 'edit': openEdit(id); break;
    case 'copy': copyInvite(button.dataset.code); break;
    case 'delete-invite': deleteInvite(button.dataset.code); break;
  }
});

['qUser', 'qRole', 'qStatus'].forEach(id => $(id).addEventListener('input', renderUsers));


(async () => {
  try {
    me = await request('/api/me');
    await Promise.all([loadUsers(), loadInvites(), loadLogs()]);
  } catch (error) {
    showMessage(error.message, true);
  }
})();
