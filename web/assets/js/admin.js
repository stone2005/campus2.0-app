import { api } from './api.js';
import { el } from './ui.js';

let cachedState = null;

export async function getAdminState() {
  if (cachedState) return cachedState;
  const data = await api.get('/api/admin/auth/me');
  cachedState = data;
  return cachedState;
}

export async function mountAdminChrome(active = '') {
  let state;
  try {
    state = await getAdminState();
  } catch (error) {
    if (error.status === 401 || error.status === 403) {
      window.location.replace('/admin/login.html');
      return null;
    }
    throw error;
  }

  if (state.stage !== 'active') {
    window.location.replace('/admin/login.html');
    return null;
  }

  const top = document.getElementById('admin-top');
  const side = document.getElementById('admin-side');
  if (!top || !side) return state;

  top.replaceChildren();
  const brand = el('div', 'brand');
  brand.append(el('span', 'brand-mark', '校'), document.createTextNode('管理后台'));
  top.append(brand);
  top.append(el('span', 'admin-env', '校内网 2.0 · v1'));

  const schoolSelect = el('select', 'school-switch');
  for (const school of state.schools) {
    const option = el('option', '', `${school.name}${school.status === 'disabled' ? '（已停用）' : ''}`);
    option.value = school.id;
    option.selected = String(school.id) === String(state.currentSchoolId);
    schoolSelect.append(option);
  }
  schoolSelect.addEventListener('change', async () => {
    try {
      await api.post('/api/admin/context/school', { schoolId: schoolSelect.value });
      window.location.reload();
    } catch (error) {
      window.alert(error.message);
    }
  });
  top.append(schoolSelect);

  const spacer = el('div', 'spacer');
  top.append(spacer);

  const user = el('div', 'admin-user');
  user.append(el('span', '', state.admin.displayName || state.admin.username));
  const logout = el('button', '', '退出');
  logout.type = 'button';
  logout.addEventListener('click', async () => {
    try {
      await api.post('/api/admin/auth/logout');
    } finally {
      window.location.replace('/admin/login.html');
    }
  });
  user.append(logout);
  top.append(user);

  side.replaceChildren();
  const items = [
    ['dashboard', '/admin/index.html', '📊 工作台'],
    ['registrations', '/admin/registrations.html', '📝 注册审核'],
    ['users', '/admin/users.html', '👥 用户管理'],
    ['apps', '/admin/apps.html', '🧭 应用管理'],
    ['exams', '/admin/exams.html', '📚 真题审核'],
    ['posts', '/admin/posts.html', '💬 社区管理'],
    ['schools', '/admin/schools.html', '🏫 学校管理'],
    ['security', '/admin/security.html', '🔐 账号安全']
  ];
  for (const [key, href, label] of items) {
    const link = el('a', active === key ? 'active' : '', label);
    link.href = href;
    side.append(link);
  }

  return state;
}
