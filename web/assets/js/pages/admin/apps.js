import { api } from '../../api.js';
import { mountAdminChrome } from '../../admin.js';
import {
  $, confirmDialog, el, formatDate, renderPagination, setLoading, statusBadge, toast
} from '../../ui.js';

const state = { page: 1 };

const chrome = await mountAdminChrome('apps');
if (chrome) await load();

$('#app-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const submit = $('#app-submit');
  const data = new FormData();
  data.append('name', $('#app-name').value.trim());
  data.append('tags', $('#app-tags').value.trim());
  data.append('description', $('#app-description').value.trim());
  data.append('downloadUrl', $('#app-url').value.trim());
  const iconInput = $('#app-icon');
  if (iconInput.files?.[0]) data.append('icon', iconInput.files[0]);

  setLoading(submit, true, '新增中…');
  try {
    await api.upload('/api/admin/apps', data);
    form.reset();
    toast('应用已新增', 'success');
    await load();
  } catch (error) {
    toast(error.message, 'error');
  } finally {
    setLoading(submit, false);
  }
});

async function load() {
  const rows = $('#rows');
  const empty = $('#empty');
  try {
    const payload = await api.getRaw(`/api/admin/apps?page=${state.page}&pageSize=20`);
    rows.replaceChildren();
    if (!payload.data.length) {
      empty.classList.remove('hidden');
      $('#total-label').textContent = '';
      $('#pagination').replaceChildren();
      return;
    }
    empty.classList.add('hidden');
    $('#total-label').textContent = `共 ${payload.meta.total} 个`;
    for (const app of payload.data) rows.append(renderRow(app));
    renderPagination($('#pagination'), payload.meta, (page) => {
      state.page = page;
      load();
    });
  } catch (error) {
    empty.classList.remove('hidden');
    empty.textContent = error.message;
  }
}

function renderRow(app) {
  const tr = document.createElement('tr');

  const name = document.createElement('td');
  const wrap = el('div', 'row-between');
  const left = el('div', 'row-between');
  const icon = el('div', 'app-icon');
  if (app.iconUrl) {
    const img = el('img');
    img.src = `/api/admin/apps/${app.id}/icon`;
    img.alt = app.name;
    icon.append(img);
  } else {
    icon.textContent = '🧭';
  }
  left.append(icon, el('b', '', app.name));
  wrap.append(left);
  name.append(wrap);
  tr.append(name);

  const tags = el('td');
  for (const tag of app.tags || []) tags.append(el('span', 'tag gray', tag), document.createTextNode(' '));
  tr.append(tags);

  tr.append(el('td', '', String(app.downloadCount)));
  const status = document.createElement('td');
  status.append(statusBadge(app.status));
  tr.append(status);
  tr.append(el('td', '', formatDate(app.createdAt)));

  const actions = el('td', 'actions');
  if (app.status === 'active') {
    const del = el('button', 'btn btn-sm btn-danger', '删除');
    del.type = 'button';
    del.addEventListener('click', async () => {
      if (!(await confirmDialog(`确认删除应用「${app.name}」？`, { confirmText: '删除', danger: true }))) return;
      try {
        await api.delete(`/api/admin/apps/${app.id}`);
        toast('应用已删除', 'success');
        await load();
      } catch (error) {
        toast(error.message, 'error');
      }
    });
    actions.append(del);
  } else {
    actions.append(el('span', 'muted', '—'));
  }
  tr.append(actions);
  return tr;
}
