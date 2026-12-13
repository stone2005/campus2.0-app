import { api } from './api.js';
import { el } from './ui.js';

let cachedUser = null;

export async function getMe() {
  if (cachedUser) return cachedUser;
  const data = await api.get('/api/auth/me');
  cachedUser = data.user;
  return cachedUser;
}

export function clearUserCache() {
  cachedUser = null;
}

export async function mountUserNav(active = '') {
  let user;
  try {
    user = await getMe();
  } catch (error) {
    if (error.status === 401) {
      window.location.replace('/login.html');
      return null;
    }
    throw error;
  }

  if (user.mustChangePassword && !window.location.pathname.endsWith('/change-password.html')) {
    window.location.replace('/change-password.html');
    return null;
  }

  const host = document.getElementById('user-nav');
  if (!host) return user;
  host.replaceChildren();

  const nav = el('div', 'nav-inner');

  const brand = el('a', 'brand');
  brand.href = '/index.html';
  brand.append(el('span', 'brand-mark', '校'), document.createTextNode('校内网 2.0'));
  nav.append(brand);

  const links = el('nav', 'nav-links');
  const items = [
    ['home', '/index.html', '首页'],
    ['apps', '/app-center.html', '应用中心'],
    ['exams', '/exam-lib.html', '真题库'],
    ['community', '/community.html', '校园社区']
  ];
  for (const [key, href, label] of items) {
    const link = el('a', `nav-link ${active === key ? 'active' : ''}`, label);
    link.href = href;
    links.append(link);
  }
  nav.append(links);

  const right = el('div', 'nav-right');
  right.append(el('span', 'school-pill', `🏫 ${user.schoolName || '本校'}`));

  const chip = el('a', 'user-chip');
  chip.href = '/profile.html';
  chip.append(el('span', 'avatar', Array.from(user.nickname || '我')[0] || '我'));
  chip.append(el('span', '', user.nickname || user.email));
  right.append(chip);

  const logout = el('button', 'link-btn', '退出');
  logout.type = 'button';
  logout.addEventListener('click', async () => {
    try {
      await api.post('/api/auth/logout');
    } finally {
      clearUserCache();
      window.location.replace('/login.html');
    }
  });
  right.append(logout);
  nav.append(right);
  host.append(nav);
  host.className = 'nav';

  return user;
}
