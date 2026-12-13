// 全站共用頁首（樣式在 /static/site-header.css）
// 用法：頁面放 <header id="siteHeader" class="site-header"></header>，後面接著載入這個檔案。
// 會自己呼叫 /api/me，依登入身分顯示連結；管理員多看到「空間管理」「借用審核」「帳號管理」。
(() => {
  const ROLE_NAMES = { admin: '管理員', teacher: '老師', student: '學生' };
  const LINKS = [
    { key: 'spaces', href: '/', text: '空間查詢', subtitle: '管理學院空間查詢系統' },
    { key: 'reservations', href: '/reservations/', text: '借用預約', subtitle: '管理學院空間與物品預約借用系統' },
    { key: 'courses', href: '/courses', text: '課程排課', subtitle: '管理學院課程排課系統' },
    { key: 'spaceAdmin', href: '/admin', text: '空間管理', subtitle: '管理學院空間管理系統', adminOnly: true },
    { key: 'review', href: '/reservations/admin/', text: '借用審核', subtitle: '管理學院借用審核管理系統', adminOnly: true },
    { key: 'users', href: '/admin/users', text: '帳號管理', subtitle: '管理學院帳號管理系統', adminOnly: true },
  ];
  const DEFAULT_SUBTITLE = '管理學院空間與課程管理系統';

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

  function esc(value) {
    return String(value ?? '').replace(/[&<>"']/g, c => (
      { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
    ));
  }

  async function logoutTo(url) {
    await fetch('/api/logout', { method: 'POST' });
    location.href = url;
  }

  // user：undefined = 還在讀取，null = 沒登入，物件 = 目前登入的使用者
  function render(user) {
    const current = currentKey();
    const isAdmin = user?.role === 'admin';

    const links = LINKS
      .filter(link => !link.adminOnly || isAdmin)
      .map(link => (link.key === current
        ? `<a href="${link.href}" class="current" aria-current="page">${link.text}</a>`
        : `<a href="${link.href}">${link.text}</a>`))
      .join('');

    let account = '';
    if (user) {
      account = `<span class="site-user">${esc(user.name)}（${esc(ROLE_NAMES[user.role] || user.role)}）</span>`
        + '<button type="button" class="site-button" data-action="switch">切換帳號</button>'
        + '<button type="button" class="site-button" data-action="logout">登出</button>';
    } else if (user === null && !isLoginPage) {
      account = `<a class="site-button" href="/login?next=${encodeURIComponent(here)}">登入</a>`;
    }

    const subtitle = LINKS.find(link => link.key === current)?.subtitle || DEFAULT_SUBTITLE;
    header.innerHTML = `
      <div class="site-header-inner">
        <a class="site-brand" href="/">
          <img src="/static/ncnu-seal.png" alt="暨南國際大學校徽">
          <span>國立暨南國際大學<small>${subtitle}</small></span>
        </a>
        <nav class="site-nav" aria-label="系統切換">${links}</nav>
        <div class="site-account">${account}</div>
      </div>`;

    // 切換帳號：登出後回到登入頁，登入完再回到這一頁
    header.querySelector('[data-action="switch"]')
      ?.addEventListener('click', () => logoutTo(`/login?next=${encodeURIComponent(here)}`));
    header.querySelector('[data-action="logout"]')
      ?.addEventListener('click', () => logoutTo('/login'));
  }

  render(undefined); // 先畫出校名和連結，不用等 /api/me
  if (isLoginPage) return;
  fetch('/api/me')
    .then(response => (response.ok ? response.json() : null))
    .then(render)
    .catch(() => render(null));
})();
