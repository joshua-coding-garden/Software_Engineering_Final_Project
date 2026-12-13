const $ = (id) => document.getElementById(id);


// 登入後要回到的頁面（網址上的 ?next=）。
// 只接受站內路徑：要 / 開頭，而且不能是 // 或 /\ 開頭，避免被導到其他網站。
function nextPage() {
  const next = new URLSearchParams(location.search).get('next') || '/';
  return /^\/(?![\/\\])/.test(next) ? next : '/';
}

function showError(text) {
  $('message').textContent = text;
  $('message').hidden = false;
}

// 從註冊完成頁過來時（?username=），先幫忙填好帳號
const presetUsername = new URLSearchParams(location.search).get('username');
if (presetUsername) {
  $('username').value = presetUsername;
  $('password').focus();
}


$('loginForm').addEventListener('submit', async (event) => {
  event.preventDefault();
  $('loginButton').disabled = true;
  $('message').hidden = true;
  try {
    const response = await fetch('/api/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: $('username').value.trim(),
        password: $('password').value,
      }),
    });
    if (!response.ok) {
      const error = await response.json().catch(() => ({}));
      throw new Error(typeof error.detail === 'string' ? error.detail : '登入失敗，請稍後再試');
    }
    location.href = nextPage(); // 登入成功：cookie 已由伺服器設定好
  } catch (error) {
    showError(error.message === 'Failed to fetch' ? '無法連線到伺服器' : error.message);
    $('password').value = '';
    $('password').focus();
  } finally {
    $('loginButton').disabled = false;
  }
});
