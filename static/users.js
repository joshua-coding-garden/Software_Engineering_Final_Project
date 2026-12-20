// 帳號管理（限管理員）：審核註冊、編輯帳號、老師邀請碼、系統日誌
const $ = (id) => document.getElementById(id);

// [中文, 英文]：畫面上用 bi() 顯示成中文一行、英文小字一行（bi 在 site-header.js）
const ROLE_NAMES = { admin: ['管理員', 'Administrator'], teacher: ['老師', 'Teacher'], student: ['學生', 'Student'] };
const STATUS_NAMES = { pending: ['審核中', 'Pending'], approved: ['已核准', 'Approved'], rejected: ['未通過', 'Rejected'] };
const INVITE_STATES = { unused: ['未使用', 'Unused'], used: ['已使用', 'Used'], expired: ['已過期', 'Expired'] };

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
    throw new Error('請先登入\nPlease log in first.');
  }
  if (response.status === 204) return null;
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(typeof data.detail === 'string'
      ? data.detail : '資料格式不正確，請檢查後再送出\nSome fields are not in the right format. Please check and try again.');
  }
  return data;
}

// 訊息是「中文\nEnglish」：中文一行、英文小字一行（setBi 在 site-header.js）
function showMessage(text, isError = false) {
  const box = $('message');
  setBi(box, text);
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
  if (!user.is_active) return `<span class="badge disabled">${bi('已停用', 'Disabled')}</span>`;
  return `<span class="badge ${user.status}">${bi(...STATUS_NAMES[user.status])}</span>`;
}

const roleText = (user) => bi(...(ROLE_NAMES[user.role] || [user.role, '']));


// ===== 等待審核的註冊 =====

function renderPending() {
  const pending = users.filter(user => user.status === 'pending');
  $('pendingCount').innerHTML = pending.length ? bi(`共 ${pending.length} 筆`, `${pending.length} in total`) : '';
  if (!pending.length) {
    $('pendingList').innerHTML = `<p class="muted empty">${bi('目前沒有等待審核的註冊。', 'No registrations are waiting for review.')}</p>`;
    return;
  }
  $('pendingList').innerHTML = `
    <div class="table-wrap">
      <table>
        <thead><tr>
          <th>${bi('學號／帳號', 'Student ID / Username')}</th><th>${bi('姓名', 'Name')}</th>
          <th>${bi('身分', 'Role')}</th><th>${bi('系所', 'Department')}</th>
          <th>${bi('電子郵件', 'Email')}</th><th>${bi('註冊時間', 'Registered')}</th><th></th>
        </tr></thead>
        <tbody>${pending.map(user => `
          <tr>
            <td class="nowrap">${esc(user.student_id || user.username)}</td>
            <td class="nowrap">${esc(user.name)}</td>
            <td class="nowrap">${roleText(user)}</td>
            <td>${bi(user.department, user.department_en)}</td>
            <td>${esc(user.email)}</td>
            <td class="nowrap">${formatTime(user.created_at)}</td>
            <td class="row-actions">
              <button type="button" data-action="approve" data-id="${user.id}">${bi('核准', 'Approve')}</button>
              <button type="button" class="danger" data-action="reject" data-id="${user.id}">${bi('退回', 'Reject')}</button>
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
  $('userCount').innerHTML = bi(`顯示 ${shown.length} / ${users.length} 個帳號`,
    `Showing ${shown.length} of ${users.length} accounts`);
  $('userRows').innerHTML = shown.length
    ? shown.map(user => `
      <tr>
        <td class="nowrap">${esc(user.username)}${user.id === me.id ? ` ${bi('（你）', '(you)')}` : ''}</td>
        <td class="nowrap">${esc(user.name)}</td>
        <td class="nowrap">${roleText(user)}</td>
        <td>${bi(user.department, user.department_en)}</td>
        <td>${esc(user.email || '—')}</td>
        <td class="nowrap">${esc(user.student_id || '—')}</td>
        <td>${statusBadge(user)}</td>
        <td class="row-actions"><button type="button" class="secondary" data-action="edit" data-id="${user.id}">${bi('編輯', 'Edit')}</button></td>
      </tr>`).join('')
    : `<tr><td colspan="8" class="muted empty">${bi('沒有符合條件的帳號。', 'No accounts match the filters.')}</td></tr>`;
}

async function loadUsers() {
  users = await request('/api/admin/users');
  renderPending();
  renderUsers();
}

async function updateUser(id, changes) {
  const updated = await request(`/api/admin/users/${id}`, { method: 'PATCH', body: JSON.stringify(changes) });
  if (changes.status) document.dispatchEvent(new Event('site:review-updated'));
  return updated;
}

// 核准：改成已核准。退回：直接刪除這個帳號（對方可以用同一個信箱、學號重新註冊）
async function reviewRegistration(id, approve) {
  const user = users.find(item => item.id === id);
  if (!approve && !confirm(`確定要退回「${user.name}」的註冊申請嗎？退回後這個帳號會直接刪除，對方要重新註冊。\n`
    + `Reject the registration of "${user.name}"? The account will be deleted and they will need to register again.`)) return;
  try {
    if (approve) {
      await updateUser(id, { status: 'approved' });
    } else {
      await request(`/api/admin/users/${id}`, { method: 'DELETE' });
      document.dispatchEvent(new Event('site:review-updated'));
    }
    showMessage(approve
      ? `已核准「${user.name}」，對方現在可以登入了。\nApproved "${user.name}". They can log in now.`
      : `已退回「${user.name}」的註冊申請，帳號已刪除。\nRejected the registration of "${user.name}" and deleted the account.`);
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
  // 退回註冊 = 刪除帳號，所以不能改成「未通過」；只有以前就是未通過的帳號才看得到這個選項
  const rejectedOption = $('editStatus').querySelector('option[value="rejected"]');
  rejectedOption.hidden = rejectedOption.disabled = editing.status !== 'rejected';
  $('editStatus').value = editing.status;
  $('editActive').value = String(editing.is_active);
  $('editPassword').value = '';
  ['editRole', 'editStatus', 'editActive'].forEach(field => { $(field).disabled = isSelf; });
  $('editSelfNote').hidden = !isSelf;
  // 自己的帳號不顯示「刪除帳號」（editSelfNote 已經說明）；不能刪的帳號按鈕是灰的，下面寫原因
  const blocker = deleteBlocker(editing);
  $('editDelete').hidden = isSelf;
  $('editDelete').disabled = Boolean(blocker);
  $('editDeleteNote').hidden = isSelf || !blocker;
  if (blocker) setBi($('editDeleteNote'), blocker);
  $('editError').hidden = true;
  $('editDialog').showModal();
}

// 不能刪除的原因（「中文\nEnglish」）；可以刪就回傳 null。後端 DELETE /api/admin/users/{id} 也會檢查
function deleteBlocker(user) {
  if (user.id === me.id) return '不能刪除自己的帳號。\nYou cannot delete your own account.';
  if (user.course_count) {
    return `這個帳號有 ${user.course_count} 門授課課程，不能刪除；請先把課程改給別的老師或刪除，或把帳號改成停用。\n`
      + `This account teaches ${user.course_count} course(s), so it cannot be deleted. `
      + 'Reassign or delete those courses first, or disable the account instead.';
  }
  if (user.reservation_count) {
    return `這個帳號有 ${user.reservation_count} 筆借用預約紀錄，不能刪除，請把帳號改成停用。\n`
      + `This account has ${user.reservation_count} reservation(s), so it cannot be deleted. Please disable it instead.`;
  }
  return null;
}

// 刪除帳號：先確認，列出會一起刪掉的資料（選課紀錄、Google 登入綁定）
$('editDelete').addEventListener('click', async () => {
  const user = editing;
  const extras = [];
  if (user.enrollment_count) extras.push([`選課紀錄 ${user.enrollment_count} 筆`, `${user.enrollment_count} enrolled course(s)`]);
  if (user.google_linked) extras.push(['Google 登入綁定', 'the Google sign-in link']);
  const extraZh = extras.length ? `會一起刪除：${extras.map(x => x[0]).join('、')}。` : '';
  const extraEn = extras.length ? ` This also deletes ${extras.map(x => x[1]).join(' and ')}.` : '';
  if (!confirm(`確定要刪除「${user.name}」（${user.username}）的帳號嗎？刪除後不能復原。${extraZh}\n`
    + `Delete the account of "${user.name}" (${user.username})? This cannot be undone.${extraEn}`)) return;

  $('editDelete').disabled = true;
  try {
    await request(`/api/admin/users/${user.id}`, { method: 'DELETE' });
    $('editDialog').close();
    if (user.status === 'pending') document.dispatchEvent(new Event('site:review-updated'));
    showMessage(`已刪除「${user.name}」（${user.username}）的帳號。\n`
      + `Deleted the account of "${user.name}" (${user.username}).`);
    await Promise.all([loadUsers(), loadLogs()]);
  } catch (error) {
    setBi($('editError'), error.message);
    $('editError').hidden = false;
    $('editDelete').disabled = false;
  }
});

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
    setBi($('editError'), '姓名不能空白\nName cannot be blank.');
    $('editError').hidden = false;
    return;
  }
  if (password && password.length < 6) {
    setBi($('editError'), '密碼至少要 6 個字元\nPassword must be at least 6 characters.');
    $('editError').hidden = false;
    return;
  }

  $('editSave').disabled = true;
  try {
    await updateUser(editing.id, changes);
    $('editDialog').close();
    showMessage(`已儲存「${changes.name}」的帳號資料${password ? '，密碼已重設' : ''}。\n`
      + `Saved the account of "${changes.name}"${password ? ' and reset the password' : ''}.`);
    await Promise.all([loadUsers(), loadLogs()]);
  } catch (error) {
    setBi($('editError'), error.message);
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
        <td><span class="badge ${invite.state}">${bi(...INVITE_STATES[invite.state])}</span></td>
        <td class="nowrap">${formatTime(invite.expires_at)}</td>
        <td class="nowrap">${invite.used_by_name ? `${esc(invite.used_by_name)}（${esc(invite.used_by_username)}）` : '—'}</td>
        <td class="nowrap">${formatTime(invite.created_at)}</td>
        <td class="row-actions">
          ${invite.state === 'unused' ? `<button type="button" class="secondary" data-action="copy" data-code="${esc(invite.code)}">${bi('複製', 'Copy')}</button>` : ''}
          ${invite.state !== 'used' ? `<button type="button" class="danger" data-action="delete-invite" data-code="${esc(invite.code)}">${bi('刪除', 'Delete')}</button>` : ''}
        </td>
      </tr>`).join('')
    : `<tr><td colspan="7" class="muted empty">${bi('還沒有產生過邀請碼。', 'No invite codes have been created yet.')}</td></tr>`;
}

$('inviteForm').addEventListener('submit', async (event) => {
  event.preventDefault();
  const days = Number($('inviteDays').value);
  if (!Number.isInteger(days) || days < 1 || days > 90) {
    showMessage('有效天數要是 1 到 90 天\nThe number of days must be between 1 and 90.', true);
    return;
  }
  try {
    const invite = await request('/api/admin/invite-codes', {
      method: 'POST',
      body: JSON.stringify({ note: $('inviteNote').value.trim() || null, days }),
    });
    $('inviteNote').value = '';
    showMessage(`已產生邀請碼 ${invite.code}，${days} 天內有效。把它交給老師，註冊時輸入即可。\n`
      + `Created invite code ${invite.code}, valid for ${days} days. Give it to the teacher to enter when registering.`);
    await Promise.all([loadInvites(), loadLogs()]);
  } catch (error) {
    showMessage(error.message, true);
  }
});

async function deleteInvite(code) {
  if (!confirm(`確定要刪除邀請碼 ${code} 嗎？刪除後這組碼就不能用來註冊。\n`
    + `Delete invite code ${code}? It can no longer be used to register.`)) return;
  try {
    await request(`/api/admin/invite-codes/${encodeURIComponent(code)}`, { method: 'DELETE' });
    showMessage(`已刪除邀請碼 ${code}。\nDeleted invite code ${code}.`);
    await Promise.all([loadInvites(), loadLogs()]);
  } catch (error) {
    showMessage(error.message, true);
  }
}

async function copyInvite(code) {
  try {
    await navigator.clipboard.writeText(code);
    showMessage(`已複製邀請碼 ${code}。\nCopied invite code ${code}.`);
  } catch {
    showMessage(`無法自動複製，請手動複製：${code}\nCould not copy automatically. Please copy it by hand: ${code}`, true);
  }
}


// ===== 系統日誌 =====

// 日誌內容是伺服器的紀錄，照原樣顯示（不翻譯）
async function loadLogs() {
  const lines = await request('/api/admin/logs?limit=200');
  $('logBox').textContent = lines.length ? lines.join('\n') : '目前還沒有日誌。\nNo log entries yet.';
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
