const $ = (id) => document.getElementById(id);

// 和後端 accounts.py 相同的規則
const STUDENT_EMAIL = /^s(\d{8,10})@mail1\.ncnu\.edu\.tw$/i;
const CHINESE_NAME = /^[一-鿿]+(?:[·‧・][一-鿿]+)*$/;
const USERNAME = /^[A-Za-z0-9_.-]{3,50}$/;
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const ROLE_NAMES = { student: ['學生', 'Student'], teacher: ['老師', 'Teacher'] };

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

// 錯誤訊息是「中文\nEnglish」：中文一行、英文小字一行（setBi 在 site-header.js）
function showError(text) {
  setBi($('message'), text);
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
  setBi(hint, studentId
    ? `學號：${studentId}（從信箱擷取，登入帳號就是學號）\nStudent ID: ${studentId} (taken from your email; it is also your username)`
    : '請用學校信箱：s學號@mail1.ncnu.edu.tw\nPlease use your school email: s<student ID>@mail1.ncnu.edu.tw');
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

// 回傳錯誤訊息（中文\nEnglish）；沒有錯誤回傳 null
function validate(data) {
  if (data.role === 'teacher') {
    if (!data.invite_code) return '請輸入系辦給的邀請碼\nPlease enter the invite code from the department office.';
    if (!USERNAME.test(data.username)) {
      return '帳號請用 3 到 50 個英文字母、數字或 _ . -\nUsername must be 3–50 letters, digits, or _ . -';
    }
    if (!EMAIL.test(data.email)) return '請輸入有效的電子郵件\nPlease enter a valid email address.';
    if (!data.name) return '請填寫姓名\nPlease enter your name.';
  } else {
    if (!STUDENT_EMAIL.test(data.email)) {
      return '學生請用學校信箱註冊，格式是 s學號@mail1.ncnu.edu.tw\n'
        + 'Students must register with their school email: s<student ID>@mail1.ncnu.edu.tw';
    }
    if (data.name.length < 2 || data.name.length > 20 || !CHINESE_NAME.test(data.name)) {
      return '姓名請填中文全名（至少 2 個中文字）\nPlease enter your full name in Chinese (at least 2 characters).';
    }
  }
  if (!data.department) return '請填寫系所\nPlease enter your department.';
  if (data.password.length < 6) return '密碼至少要 6 個字元\nPassword must be at least 6 characters.';
  if (data.password !== $('password2').value) return '兩次輸入的密碼不一樣\nThe two passwords do not match.';
  return null;
}

// 確認視窗的每一列：[中文標題, 英文標題, 內容]；身分的內容也是中英兩行，其他是使用者填的資料
function confirmRows(data) {
  const rows = [['身分', 'Role', bi(...ROLE_NAMES[data.role])]];
  if (data.role === 'student') {
    const studentId = studentIdFromEmail();
    rows.push(['學號', 'Student ID', esc(studentId)],
      ['登入帳號', 'Username', bi(`${studentId}（學號）`, `${studentId} (student ID)`)]);
  } else {
    rows.push(['邀請碼', 'Invite code', esc(data.invite_code)], ['登入帳號', 'Username', esc(data.username)]);
  }
  rows.push(['姓名', 'Name', esc(data.name)], ['電子郵件', 'Email', esc(data.email)],
    ['系所', 'Department', esc(data.department)]);
  if (data.phone) rows.push(['聯絡電話', 'Phone', esc(data.phone)]);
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
  // 內容在 confirmRows 裡已經跳脫或由 bi() 產生
  $('confirmList').innerHTML = confirmRows(data)
    .map(([label, labelEn, value]) => `<dt>${bi(label, labelEn)}</dt><dd>${value}</dd>`)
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
      throw new Error(typeof result.detail === 'string'
        ? result.detail : '資料格式不正確，請檢查後再送出\nSome fields are not in the right format. Please check and try again.');
    }
    $('confirmDialog').close();
    $('registerForm').hidden = true;
    setBi($('doneText'), result.status === 'approved'
      ? `你的帳號是 ${result.username}，現在就可以登入。\nYour username is ${result.username}. You can log in now.`
      : `你的帳號是 ${result.username}（學號）。系辦核准後就可以登入。\n`
        + `Your username is ${result.username} (your student ID). You can log in after the department office approves it.`);
    $('loginLink').href = `/login?username=${encodeURIComponent(result.username)}`;
    $('doneCard').hidden = false;
  } catch (error) {
    $('confirmDialog').close();
    showError(error.message === 'Failed to fetch'
      ? '無法連線到伺服器\nCannot connect to the server.' : error.message);
  } finally {
    $('confirmButton').disabled = false;
  }
});

updateRoleFields();
