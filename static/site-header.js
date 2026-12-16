// 全站共用頁首（樣式在 /static/site-header.css）
// 用法：頁面放 <header id="siteHeader" class="site-header"></header>，後面接著載入這個檔案。
// 會自己呼叫 /api/me，依登入身分顯示連結；管理員多看到「空間管理」「借用審核」「帳號管理」。
// 這個檔案也提供全站共用的中英雙語工具 bi()、setBi()：每一頁都先載入這個檔案，才載入自己的程式。
// 「每個分頁各自登入」也在這裡：要比其他程式的 fetch 先準備好，所以放在最前面。


// ---------- 每個分頁各自登入 ----------
// 同一個瀏覽器可以開好幾個分頁，各自登入不同帳號（例如管理員、老師、學生各開一個分頁）。
// 伺服器那邊的說明在 auth.py「每個分頁各自登入」。這裡做的事：
//   - 分頁把自己的登入代號記在 sessionStorage（每個分頁各一份，重新整理還在）
//   - fetch 本站網址時，自動加上 X-Session-Slot 標頭，伺服器就知道是哪一個分頁
//   - 換頁、送出表單時瀏覽器只會帶 cookie，所以在這個分頁被點到、按鍵、被切到前面時，
//     先把 session_slot cookie 改成這個分頁的代號（一次只會操作一個分頁）
//   - 從別的分頁點連結開出來的新分頁：沿用 cookie 裡的代號，也就是開出它的那個分頁的帳號
//   - 自己沒登入過的分頁就是沒登入，不會變成別的分頁的帳號
const tabSession = (() => {
  const STORAGE_KEY = 'ncnu_session_slot';
  const COOKIE = 'session_slot';
  const HEADER = 'X-Session-Slot';
  const LOGGED_OUT = '-'; // 這個分頁沒登入（伺服器那邊也認得這個代號）
  const WAITING = '?';    // 去 Google 登入了：回來時沿用伺服器剛設定的代號

  function read() {
    try { return sessionStorage.getItem(STORAGE_KEY); } catch { return null; }
  }
  function store(slot) {
    try {
      if (slot) sessionStorage.setItem(STORAGE_KEY, slot);
      else sessionStorage.removeItem(STORAGE_KEY);
    } catch { /* 瀏覽器不讓用 sessionStorage：維持舊做法，整個瀏覽器同一個帳號 */ }
  }
  function cookieSlot() {
    const part = document.cookie.split('; ').find(item => item.startsWith(`${COOKIE}=`));
    return part ? part.slice(COOKIE.length + 1) : null;
  }
  // 這個分頁的代號；null = 不用管（還沒有人用分頁登入過，或正在去 Google 登入）
  function ownSlot() {
    const slot = read();
    if (slot === WAITING) return null;
    if (slot) return slot;
    if (!cookieSlot()) return null;
    store(LOGGED_OUT); // 別的分頁登入了，這個分頁自己還沒登入
    return LOGGED_OUT;
  }
  // 把 cookie 改成這個分頁的代號（代號只有英數字和「-」，不用跳脫）
  function useThisTab() {
    const slot = ownSlot();
    if (slot && cookieSlot() !== slot) document.cookie = `${COOKIE}=${slot}; path=/; samesite=lax`;
  }

  // 剛打開、還沒有自己代號的頁面（點連結開的新分頁、從 Google 登入回來）：沿用 cookie 裡的代號
  if (!read() || read() === WAITING) store(cookieSlot());
  if (document.visibilityState === 'visible') useThisTab();

  for (const type of ['pointerdown', 'keydown', 'submit']) document.addEventListener(type, useThisTab, true);
  for (const type of ['focus', 'pageshow', 'beforeunload']) window.addEventListener(type, useThisTab);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') useThisTab();
  });

  const originalFetch = window.fetch.bind(window);
  window.fetch = (input, init = {}) => {
    const slot = ownSlot();
    let url = null;
    try {
      url = new URL(input instanceof Request ? input.url : String(input), location.href);
    } catch { /* 網址有錯就交給原本的 fetch 回報 */ }
    if (!slot || !url || url.origin !== location.origin) return originalFetch(input, init);
    const headers = new Headers(init.headers ?? (input instanceof Request ? input.headers : undefined));
    headers.set(HEADER, slot);
    return originalFetch(input, { ...init, headers });
  };

  return {
    // 登入成功：記住伺服器給的代號（login.js）
    set(slot) { store(slot); useThisTab(); },
    // 登出：只有這個分頁變成沒登入，其他分頁不受影響
    loggedOut() { store(LOGGED_OUT); useThisTab(); },
    // 改用 Google 登入：先放下代號，從 Google 回來時沿用伺服器剛設定的代號（login.js）
    forget() { store(WAITING); },
  };
})();


// ---------- 中英雙語：中文下面一行小字英文 ----------

// bi('登入', 'Log In') → <span class="bi"><span>登入</span><small lang="en">Log In</small></span>
//   和借用模組 Jinja 的 bi() 巨集輸出一樣的 HTML；樣式在 site-header.css 的 .bi
//   中文、英文都會先跳脫，放課名這類資料也安全；沒有英文時只輸出中文
function bi(zh, en) {
  const escape = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
  return en
    ? `<span class="bi"><span>${escape(zh)}</span><small lang="en">${escape(en)}</small></span>`
    : escape(zh);
}

// 把「中文\nEnglish」放進 el：第一行是中文，換行後面的是英文小字（後端的錯誤訊息就是這個格式）
//   沒有換行時只放中文；用 textContent 放字，訊息裡就算有 HTML 也不會被執行
function setBi(el, text) {
  const [zh, ...rest] = String(text ?? '').split('\n');
  const en = rest.join(' ').trim();
  el.textContent = zh;
  if (!en) return;
  const small = document.createElement('small');
  small.className = 'english';
  small.lang = 'en';
  small.textContent = en;
  el.append(small);
}


// ---------- 頁首 ----------
(() => {
  const ROLE_NAMES = { admin: ['管理員', 'Administrator'], teacher: ['老師', 'Teacher'], student: ['學生', 'Student'] };
  // en：連結的英文（短，頁首才放得下）；subtitleEn：校名下面那行的英文
  const LINKS = [
    { key: 'spaces', href: '/', text: '空間查詢', en: 'Spaces',
      subtitle: '管理學院空間查詢系統', subtitleEn: 'Space Search' },
    { key: 'reservations', href: '/reservations/', text: '借用預約', en: 'Reservations',
      subtitle: '管理學院空間與物品預約借用系統', subtitleEn: 'Space & Equipment Reservations' },
    { key: 'courses', href: '/courses', text: '課程排課', en: 'Courses',
      review: { key: 'courses', href: '/courses#courseListCard', text: '開課審核', en: 'Course Requests' },
      subtitle: '管理學院課程排課系統', subtitleEn: 'Course Scheduling' },
    { key: 'spaceAdmin', href: '/admin', text: '空間管理', en: 'Space Admin',
      subtitle: '管理學院空間管理系統', subtitleEn: 'Space Administration', adminOnly: true },
    { key: 'review', href: '/reservations/admin/', text: '借用審核', en: 'Review',
      review: { key: 'reservations', href: '/reservations/admin/?pending=1#reservation-review', text: '借用審核', en: 'Reservation Review' },
      subtitle: '管理學院借用審核管理系統', subtitleEn: 'Reservation Review', adminOnly: true },
    { key: 'users', href: '/admin/users', text: '帳號管理', en: 'Accounts',
      review: { key: 'accounts', href: '/admin/users#pending-registrations', text: '註冊審核', en: 'Account Requests' },
      subtitle: '管理學院帳號管理系統', subtitleEn: 'Account Administration', adminOnly: true },
  ];
  const DEFAULT_SUBTITLE = { subtitle: '管理學院空間與課程管理系統', subtitleEn: 'Spaces & Courses' };

  const header = document.getElementById('siteHeader');
  const path = location.pathname;
  const here = path + location.search;
  const isLoginPage = path === '/login';

  // 目前在哪個系統（登入頁不屬於任何一個）
  function currentKey() {
    if (path.startsWith('/reservations/admin')) return 'review';
    if (path.startsWith('/reservations')) return 'reservations';
    if (path.startsWith('/courses')) return 'courses';
    if (path.startsWith('/admin/users')) return 'users';
    if (path.startsWith('/admin')) return 'spaceAdmin';
    if (path === '/') return 'spaces';
    return null;
  }

  // 只登出這個分頁的帳號，其他分頁的登入不受影響
  async function logoutTo(url) {
    await fetch('/api/logout', { method: 'POST' });
    tabSession.loggedOut();
    location.href = url;
  }

  function reviewBadge(review) {
    return review ? `<span class="site-review-badge" data-review-count="${review.key}" hidden></span>` : '';
  }

  // user：undefined = 還在讀取，null = 沒登入，物件 = 目前登入的使用者
  function render(user) {
    const current = currentKey();
    const isAdmin = user?.role === 'admin';

    const links = LINKS
      .filter(link => !link.adminOnly || isAdmin)
      .map(link => {
        const active = link.key === current ? ' class="current" aria-current="page"' : '';
        return `<a href="${link.href}"${active}>${bi(link.text, link.en)}${isAdmin ? reviewBadge(link.review) : ''}</a>`;
      })
      .join('');

    let account = '';
    if (user) {
      // 名字不翻譯，只有身分有英文，例如「王大明老師（老師）」下面是「Teacher」
      const [roleZh, roleEn] = ROLE_NAMES[user.role] || [user.role, ''];
      account = `<span class="site-user">${bi(`${user.name}（${roleZh}）`, roleEn)}</span>`
        + `<button type="button" class="site-button" data-action="switch">${bi('切換帳號', 'Switch Account')}</button>`
        + `<button type="button" class="site-button" data-action="logout">${bi('登出', 'Log Out')}</button>`;
    } else if (user === null && !isLoginPage) {
      account = `<a class="site-button" href="/login?next=${encodeURIComponent(here)}">${bi('登入', 'Log In')}</a>`;
    }

    const { subtitle, subtitleEn } = LINKS.find(link => link.key === current) || DEFAULT_SUBTITLE;
    header.innerHTML = `
      <div class="site-header-inner">
        <a class="site-brand" href="/">
          <img src="/static/ncnu-seal.png" alt="暨南國際大學校徽 NCNU emblem">
          <span>國立暨南國際大學<small>${subtitle}</small><small lang="en">National Chi Nan University · ${subtitleEn}</small></span>
        </a>
        <nav class="site-nav" aria-label="系統切換 System navigation">${links}</nav>
        <div class="site-account">${account}</div>
      </div>`;

    // 切換帳號：登出後回到登入頁，登入完再回到這一頁
    header.querySelector('[data-action="switch"]')
      ?.addEventListener('click', () => logoutTo(`/login?next=${encodeURIComponent(here)}`));
    header.querySelector('[data-action="logout"]')
      ?.addEventListener('click', () => logoutTo('/login'));

    header.dataset.role = user?.role ?? '';
    header.dispatchEvent(new Event('site:account'));
    if (isAdmin) mountReviewBell();
  }

  function mountReviewBell() {
    const bell = document.createElement('aside');
    bell.className = 'site-review';
    bell.hidden = true;
    bell.innerHTML = `
      <button type="button" class="site-review-toggle" aria-label="待審核通知 / Pending reviews"
        aria-expanded="false" aria-controls="site-review-panel">
        <svg viewBox="0 0 24 24" width="23" height="23" fill="none" stroke="currentColor"
          stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9m-8 12a2 2 0 0 0 4 0"/>
        </svg>
        <span class="site-review-badge" aria-hidden="true" data-review-count="total" hidden></span>
      </button>
      <section id="site-review-panel" class="site-review-panel" aria-labelledby="site-review-title" inert>
        <h2 id="site-review-title">${bi('待審核通知', 'Pending Reviews')}</h2>
        <ul></ul>
        <p>${bi('目前沒有待審核項目', 'No pending reviews')}</p>
      </section>`;
    document.body.append(bell);

    const button = bell.querySelector('button');
    const panel = bell.querySelector('section');
    const list = panel.querySelector('ul');
    const empty = panel.querySelector('p');
    const targets = LINKS.flatMap(link => link.review ? [link.review] : []);
    const items = targets.map(review => {
      const item = document.createElement('li');
      item.innerHTML = `<a href="${review.href}">${bi(review.text, review.en)}${reviewBadge(review)}</a>`;
      list.append(item);
      return item;
    });

    function setOpen(open) {
      button.setAttribute('aria-expanded', String(open));
      panel.inert = !open;
    }

    let request;
    async function refresh() {
      request?.abort();
      const controller = new AbortController();
      request = controller;
      try {
        const response = await fetch('/api/admin/pending-reviews', { signal: controller.signal, cache: 'no-store' });
        if (response.status === 401 || response.status === 403) {
          document.querySelectorAll('[data-review-count]').forEach(badge => { badge.hidden = true; });
          setOpen(false);
          bell.hidden = true;
          return;
        }
        if (!response.ok) return;
        const counts = await response.json();
        if (controller.signal.aborted) return;
        const total = targets.reduce((sum, review) => sum + counts[review.key], 0);
        document.querySelectorAll('[data-review-count]').forEach(badge => {
          const count = badge.dataset.reviewCount === 'total' ? total : counts[badge.dataset.reviewCount];
          badge.textContent = count;
          badge.hidden = !count;
          badge.setAttribute('aria-label', `${count} 件待審核 / ${count} pending reviews`);
        });
        items.forEach((item, index) => { item.hidden = !counts[targets[index].key]; });
        empty.hidden = Boolean(total);
        button.setAttribute('aria-label', `待審核通知，${total} 件 / Pending reviews, ${total} items`);
        bell.hidden = false;
      } catch {
        // 保留最後一次成功取得的件數，下一次更新會重試。
      }
    }

    button.addEventListener('click', () => {
      const open = panel.inert;
      setOpen(open);
      if (open) refresh();
    });
    list.addEventListener('click', event => {
      if (event.target.closest('a')) {
        setOpen(false);
        button.focus({ preventScroll: true });
      }
    });
    document.addEventListener('click', event => {
      if (!bell.contains(event.target)) setOpen(false);
    });
    document.addEventListener('keydown', event => {
      if (event.key === 'Escape' && !panel.inert && !event.defaultPrevented) {
        setOpen(false);
        button.focus();
      }
    });
    document.addEventListener('site:review-updated', refresh);
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) refresh();
    });
    window.addEventListener('pageshow', event => { if (event.persisted) refresh(); });
    window.setInterval(() => { if (!document.hidden) refresh(); }, 30000);
    refresh();
  }

  render(undefined); // 先畫出校名和連結，不用等 /api/me
  if (isLoginPage) return;
  fetch('/api/me')
    .then(response => (response.ok ? response.json() : null))
    .then(render)
    .catch(() => render(null));
})();

// 保留系所欄位的自由輸入，將 datalist 的建議交給共用的展開動畫。
document.addEventListener('DOMContentLoaded', () => {
  document.querySelectorAll('input[list]').forEach(input => {
    const source = input.list;
    if (!source) return;

    const wrapper = document.createElement('span');
    wrapper.className = 'site-suggestions';
    input.before(wrapper);
    wrapper.append(input);
    const list = document.createElement('span');
    list.id = `${source.id}-suggestions`;
    list.className = 'site-suggestions-list';
    list.setAttribute('role', 'listbox');
    list.setAttribute('aria-label', '系所建議 / Department suggestions');
    list.inert = true;
    const arrow = document.createElement('span');
    arrow.className = 'site-chevron';
    arrow.setAttribute('aria-hidden', 'true');
    wrapper.append(arrow, list);

    input.removeAttribute('list');
    input.setAttribute('autocomplete', 'off');
    input.setAttribute('role', 'combobox');
    input.setAttribute('aria-autocomplete', 'list');
    input.setAttribute('aria-controls', list.id);
    input.setAttribute('aria-expanded', 'false');

    let active = -1;
    let options = [];
    function setOpen(open) {
      wrapper.classList.toggle('is-open', open);
      input.setAttribute('aria-expanded', String(open));
      list.inert = !open;
      if (!open) input.removeAttribute('aria-activedescendant');
    }

    function showOptions() {
      const query = input.value.trim().toLocaleLowerCase();
      options = Array.from(source.options).filter(option => !option.disabled && option.value
        && [option.value, option.label].some(text => text.toLocaleLowerCase().includes(query)));
      active = -1;
      input.removeAttribute('aria-activedescendant');
      if (!options.length) {
        setOpen(false);
        return;
      }
      list.replaceChildren(...options.map((option, index) => {
        const row = document.createElement('span');
        row.id = `${list.id}-${index}`;
        row.dataset.index = index;
        row.setAttribute('role', 'option');
        row.setAttribute('aria-selected', 'false');
        row.innerHTML = bi(option.value, option.getAttribute('label'));
        return row;
      }));
      setOpen(true);
    }

    function choose(index) {
      input.value = options[index].value;
      setOpen(false);
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
    }

    input.addEventListener('click', () => {
      if (list.inert) showOptions();
      else setOpen(false);
    });
    input.addEventListener('input', event => { if (event.isTrusted) showOptions(); });
    input.addEventListener('blur', () => setOpen(false));
    input.addEventListener('keydown', event => {
      if (event.isComposing) return;
      if (event.key === 'Escape' && !list.inert) {
        event.preventDefault();
        setOpen(false);
      } else if (event.key === 'Enter' && !list.inert && active >= 0) {
        event.preventDefault();
        choose(active);
      } else if (['ArrowDown', 'ArrowUp'].includes(event.key)) {
        if (list.inert) showOptions();
        if (list.inert) return;
        event.preventDefault();
        list.children[active]?.setAttribute('aria-selected', 'false');
        active = event.key === 'ArrowDown' ? Math.min(active + 1, options.length - 1)
          : active < 0 ? options.length - 1 : Math.max(active - 1, 0);
        const selected = list.children[active];
        selected.setAttribute('aria-selected', 'true');
        input.setAttribute('aria-activedescendant', selected.id);
        selected.scrollIntoView({ block: 'nearest' });
      }
    });
    list.addEventListener('mousedown', event => event.preventDefault());
    list.addEventListener('click', event => {
      const option = event.target.closest('[data-index]');
      if (option && !list.inert) {
        event.preventDefault();
        choose(Number(option.dataset.index));
      }
    });
    new MutationObserver(() => {
      if (!list.inert) showOptions();
    }).observe(source, { childList: true, subtree: true });
  });
});
