import { api } from '../api.js';
import { mountUserNav } from '../auth.js';
import { el, renderEmpty } from '../ui.js';

let apps = [];
let currentCategory = '';

const user = await mountUserNav('apps');
if (user) {
  document.getElementById('page-sub').textContent = `学生自制小工具集散地 · ${user.schoolName}`;
  await loadApps();
}

async function loadApps() {
  try {
    const data = await api.get('/api/apps?page=1&pageSize=50');
    apps = data;
    renderCategories();
    renderApps();
  } catch (error) {
    document.getElementById('page-sub').textContent = error.message;
  }
}

function categories() {
  const set = new Set();
  for (const app of apps) {
    for (const tag of app.tags || []) set.add(tag);
  }
  return Array.from(set);
}

function renderCategories() {
  const host = document.getElementById('categories');
  host.replaceChildren();
  const all = el('button', `pill ${currentCategory ? '' : 'active'}`, '全部');
  all.type = 'button';
  all.addEventListener('click', () => {
    currentCategory = '';
    renderCategories();
    renderApps();
  });
  host.append(all);
  for (const category of categories()) {
    const button = el('button', `pill ${currentCategory === category ? 'active' : ''}`, category);
    button.type = 'button';
    button.addEventListener('click', () => {
      currentCategory = category;
      renderCategories();
      renderApps();
    });
    host.append(button);
  }
}

function renderApps() {
  const host = document.getElementById('app-list');
  const list = currentCategory
    ? apps.filter((app) => (app.tags || []).includes(currentCategory))
    : apps;
  if (!list.length) {
    renderEmpty(host, currentCategory ? '该分类暂无应用' : '当前无应用');
    return;
  }
  host.replaceChildren();
  for (const app of list) {
    const card = el('article', 'card app-card');

    const icon = el('div', 'app-icon');
    if (app.iconUrl) {
      const img = el('img');
      img.src = app.iconUrl;
      img.alt = app.name;
      icon.append(img);
    } else {
      icon.textContent = '🧭';
    }

    const body = el('div', 'grow');
    body.append(el('h3', '', app.name));
    body.append(el('p', '', app.description));

    const tags = el('div', 'tag-row');
    for (const tag of app.tags || []) tags.append(el('span', 'tag gray', tag));
    tags.append(el('span', 'file-meta', `下载 ${app.downloadCount} 次`));
    body.append(tags);

    const actions = el('div', 'mt-8');
    const download = el('a', 'btn btn-sm btn-primary', '打开 / 下载');
    download.href = app.downloadUrl;
    download.target = '_blank';
    download.rel = 'noopener';
    actions.append(download);
    body.append(actions);

    card.append(icon, body);
    host.append(card);
  }
}
