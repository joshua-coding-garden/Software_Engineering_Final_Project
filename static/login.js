const $ = (id) => document.getElementById(id);


// 登入後要回到的頁面（網址上的 ?next=）。
// 只接受站內頁面，避免被導到其他網站。不能只檢查字串開頭：瀏覽器解析網址時會刪掉 Tab、換行，
// 也會把 \ 當成 /，所以 /%09/evil.com 會變成 //evil.com（外部網站）。
// 這裡先用 URL() 照瀏覽器的規則解析，再確認解析後還是本站。
function nextPage() {
  const next = new URLSearchParams(location.search).get('next');
  if (!next || !next.startsWith('/')) return '/';
  try {
    const url = new URL(next, location.origin);
    return url.origin === location.origin ? url.pathname + url.search + url.hash : '/';
  } catch {
    return '/';
  }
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
