const $ = (id) => document.getElementById(id);

// 和後端 accounts.py 相同的規則
const STUDENT_EMAIL = /^s(\d{8,10})@mail1\.ncnu\.edu\.tw$/i;
const CHINESE_NAME = /^[一-鿿]+(?:[·‧・][一-鿿]+)*$/;
const USERNAME = /^[A-Za-z0-9_.-]{3,50}$/;
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const ROLE_NAMES = { student: '學生', teacher: '老師' };

let pendingData = null; // 按「下一步」後、等待二次確認的資料

function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, c => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
}

function currentRole() {
  return document.querySelector('input[name="role"]:checked').value;
}

function studentIdFromEmail() {
  const match = STUDENT_EMAIL.exec($('email').value.trim());
  return match ? match[1] : null;
}

function showError(text) {
  $('message').textContent = text;
  $('message').hidden = false;
  $('message').scrollIntoView({ block: 'nearest' });
}

// 學生：輸入學校信箱時，即時顯示擷取到的學號
function updateEmailHint() {
  const hint = $('emailHint');
  if (currentRole() !== 'student') {
    hint.textContent = '';
    hint.classList.remove('ok');
    return;
  }
  const studentId = studentIdFromEmail();
  hint.textContent = studentId
    ? `學號：${studentId}（從信箱擷取，登入帳號就是學號）`
    : '請用學校信箱：s學號@mail1.ncnu.edu.tw';
  hint.classList.toggle('ok', Boolean(studentId));
}

function updateRoleFields() {
  const role = currentRole();
  document.querySelectorAll('[data-role]').forEach(element => {
    element.hidden = element.dataset.role !== role;
  });
  $('email').placeholder = role === 'student' ? 's111213001@mail1.ncnu.edu.tw' : 'name@example.com';
  $('message').hidden = true;
  updateEmailHint();
}

function readForm() {
  const role = currentRole();
  return {
    role,
    email: $('email').value.trim().toLowerCase(),
    name: $('name').value.trim(),
    department: $('department').value.trim(),
    phone: $('phone').value.trim() || null,
    password: $('password').value,
    username: role === 'teacher' ? $('username').value.trim() : null,
    invite_code: role === 'teacher' ? $('inviteCode').value.trim().toUpperCase() : null,
  };
}

// 回傳錯誤訊息；沒有錯誤回傳 null
function validate(data) {
  if (data.role === 'teacher') {
    if (!data.invite_code) return '請輸入系辦給的邀請碼';
    if (!USERNAME.test(data.username)) return '帳號請用 3 到 50 個英文字母、數字或 _ . -';
    if (!EMAIL.test(data.email)) return '請輸入有效的電子郵件';
    if (!data.name) return '請填寫姓名';
  } else {
    if (!STUDENT_EMAIL.test(data.email)) return '學生請用學校信箱註冊，格式是 s學號@mail1.ncnu.edu.tw';
    if (data.name.length < 2 || data.name.length > 20 || !CHINESE_NAME.test(data.name)) {
      return '姓名請填中文全名（至少 2 個中文字）';
    }
  }
  if (!data.department) return '請填寫系所';
  if (data.password.length < 6) return '密碼至少要 6 個字元';
  if (data.password !== $('password2').value) return '兩次輸入的密碼不一樣';
  return null;
}

function confirmRows(data) {
  const rows = [['身分', ROLE_NAMES[data.role]]];
  if (data.role === 'student') {
    const studentId = studentIdFromEmail();
    rows.push(['學號', studentId], ['登入帳號', `${studentId}（學號）`]);
  } else {
    rows.push(['邀請碼', data.invite_code], ['登入帳號', data.username]);
  }
  rows.push(['姓名', data.name], ['電子郵件', data.email], ['系所', data.department]);
  if (data.phone) rows.push(['聯絡電話', data.phone]);
  return rows;
}


document.querySelectorAll('input[name="role"]').forEach(radio => {
  radio.addEventListener('change', updateRoleFields);
});
$('email').addEventListener('input', updateEmailHint);

// 第一步：檢查格式，通過就打開確認視窗
$('registerForm').addEventListener('submit', (event) => {
  event.preventDefault();
  $('message').hidden = true;
  const data = readForm();
  const error = validate(data);
  if (error) {
    showError(error);
    return;
  }
  pendingData = data;
  $('confirmList').innerHTML = confirmRows(data)
    .map(([label, value]) => `<dt>${esc(label)}</dt><dd>${esc(value)}</dd>`)
    .join('');
  $('confirmDialog').showModal();
});

$('backButton').addEventListener('click', () => $('confirmDialog').close());

// 第二步：確認後才真正送出
$('confirmButton').addEventListener('click', async () => {
  $('confirmButton').disabled = true;
  try {
    const response = await fetch('/api/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...pendingData, confirmed: true }),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(typeof result.detail === 'string' ? result.detail : '資料格式不正確，請檢查後再送出');
    }
    $('confirmDialog').close();
    $('registerForm').hidden = true;
    $('doneText').textContent = result.status === 'approved'
      ? `你的帳號是 ${result.username}，現在就可以登入。`
      : `你的帳號是 ${result.username}（學號）。系辦核准後就可以登入。`;
    $('loginLink').href = `/login?username=${encodeURIComponent(result.username)}`;
    $('doneCard').hidden = false;
  } catch (error) {
    $('confirmDialog').close();
    showError(error.message === 'Failed to fetch' ? '無法連線到伺服器' : error.message);
  } finally {
    $('confirmButton').disabled = false;
  }
});

updateRoleFields();
