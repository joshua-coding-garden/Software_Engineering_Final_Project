const $ = (id) => document.getElementById(id);

// 每個分頁各自登入（tabSession 在 site-header.js）；瀏覽器還在用快取的舊版 site-header.js 時沒有它，
// 就照舊整個瀏覽器同一個帳號，登入不會因此失敗
const thisTab = typeof tabSession === 'object' ? tabSession : { set() {}, forget() {} };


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

// 錯誤訊息是「中文\nEnglish」：中文一行、英文小字一行（setBi 在 site-header.js）
function showError(text) {
  setBi($('message'), text);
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
      throw new Error(typeof error.detail === 'string'
        ? error.detail : '登入失敗，請稍後再試\nLogin failed. Please try again later.');
    }
    // 登入成功：cookie 已由伺服器設定好；這個分頁記住自己的登入代號，其他分頁的登入不受影響
    const user = await response.json();
    thisTab.set(user.session_slot);
    location.href = nextPage();
  } catch (error) {
    showError(error.message === 'Failed to fetch'
      ? '無法連線到伺服器\nCannot connect to the server.' : error.message);
    $('password').value = '';
    $('password').focus();
  } finally {
    $('loginButton').disabled = false;
  }
});

// Google sign-in errors use fixed messages, never provider token or error contents.
// 中文\nEnglish，由 showError 分成兩行顯示
const googleErrors = {
  state: 'Google 登入請求已失效，請重新操作。\nThe Google sign-in request has expired. Please try again.',
  cancelled: '已取消 Google 登入。\nGoogle sign-in was cancelled.',
  verification: 'Google 身分驗證失敗，請重新操作。\nGoogle verification failed. Please try again.',
  blocked: '帳號未核准、已停用或不適用 Google 登入。\nThis account is not approved, is disabled, or cannot use Google sign-in.',
  unavailable: '此 Google 帳號尚未綁定可登入的帳號，請先使用原帳密綁定。\nThis Google account is not linked to any account yet. Please link it with your username and password first.',
  linked: 'Google 或系統帳號已綁定，不會覆蓋原綁定。\nThe Google account or this account is already linked; the existing link was kept.',
  database: '資料庫暫時無法處理登入，請稍後再試。\nThe database cannot process the sign-in right now. Please try again later.',
};
const googleError = new URLSearchParams(location.search).get('google_error');
if (Object.hasOwn(googleErrors, googleError)) showError(googleErrors[googleError]);

// 改用 Google 登入：先放下這個分頁原本的登入代號，從 Google 回來時改用新的登入
// 按住 Ctrl、Shift 開新分頁時不用：這個分頁沒有離開
document.querySelector('.google-login-button').addEventListener('click', (event) => {
  if (!event.ctrlKey && !event.metaKey && !event.shiftKey) thisTab.forget();
});
$('googleLinkButton').addEventListener('click', async () => {
  if (!$('loginForm').reportValidity()) return;
  $('googleLinkButton').disabled = true;
  $('message').hidden = true;
  try {
    const response = await fetch('/auth/google/link', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: $('username').value.trim(), password: $('password').value }),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(typeof result.detail === 'string' ? result.detail : '綁定失敗\nLinking failed.');
    }
    const url = new URL(result.url);
    if (url.origin !== 'https://accounts.google.com') throw new Error('登入網址無效\nInvalid sign-in URL.');
    thisTab.forget();
    location.href = url.href;
  } catch (error) {
    showError(error.message);
  } finally {
    $('password').value = '';
    $('googleLinkButton').disabled = false;
  }
});
