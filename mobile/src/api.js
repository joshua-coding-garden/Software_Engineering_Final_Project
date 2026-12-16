// 呼叫後端 API。登入用的 token 在 HttpOnly cookie；這個分頁用的是哪一個登入（代號）
// 記在 sessionStorage，請求時用 X-Session-Slot 標頭告訴伺服器（做法見 auth.py「每個分頁各自登入」）。
const SLOT_KEY = 'm_session_slot';

export const slot = {
  get: () => sessionStorage.getItem(SLOT_KEY),
  set: (value) => sessionStorage.setItem(SLOT_KEY, value),
  clear: () => sessionStorage.removeItem(SLOT_KEY),
};

export class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

function headers(extra = {}) {
  const current = slot.get();
  return current ? { ...extra, 'X-Session-Slot': current } : extra;
}

const NETWORK_ERROR = '無法連線到伺服器\nCannot connect to the server.';

async function send(path, options) {
  try {
    return await fetch(path, options);
  } catch {
    throw new ApiError(NETWORK_ERROR, 0);
  }
}

// 後端的錯誤訊息是「中文\nEnglish」
async function errorFrom(response) {
  const body = await response.json().catch(() => ({}));
  const detail = typeof body.detail === 'string'
    ? body.detail
    : '操作失敗，請稍後再試\nSomething went wrong. Please try again later.';
  return new ApiError(detail, response.status);
}

export async function api(path, { method = 'GET', body } = {}) {
  const response = await send(path, {
    method,
    headers: headers(body === undefined ? {} : { 'Content-Type': 'application/json' }),
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!response.ok) throw await errorFrom(response);
  return response.status === 204 ? null : response.json();
}

// 借用預約模組用的是 HTML 表單：成功會轉到 /reservations/?notice=代碼，
// 表單有錯會回傳含 .error-message 的頁面。這裡把兩種結果都轉成資料。
export async function postForm(path, params) {
  const response = await send(path, {
    method: 'POST',
    headers: headers({ 'Content-Type': 'application/x-www-form-urlencoded' }),
    body: params ? params.toString() : '',
  });
  const type = response.headers.get('content-type') || '';
  if (type.includes('application/json')) {
    throw await errorFrom(response);
  }
  const notice = new URL(response.url).searchParams.get('notice');
  if (response.ok && notice) return notice;

  const page = new DOMParser().parseFromString(await response.text(), 'text/html');
  const box = page.querySelector('.error-message');
  if (box) {
    const zh = box.querySelector('strong')?.textContent.trim() || '送出失敗';
    const en = box.querySelector('small')?.textContent.trim() || '';
    throw new ApiError(en ? `${zh}\n${en}` : zh, response.status);
  }
  if (response.ok) return notice || '';
  throw new ApiError('送出失敗，請稍後再試\nSubmission failed. Please try again later.', response.status);
}
