import { api } from '../../api.js';
import { mountAdminChrome } from '../../admin.js';
import {
  $, DEGREE_LABELS, confirmDialog, el, formModal, formatDate, renderPagination,
  statusBadge, toast
} from '../../ui.js';

const state = { page: 1, status: '', keyword: '' };
let schools = [];

const chrome = await mountAdminChrome('users');
if (chrome) {
  try {
    schools = await api.get('/api/admin/schools');
  } catch {
    schools = [];
  }
  await load();
}

$('#search').addEventListener('click', () => {
  state.status = $('#status-filter').value;
  state.keyword = $('#keyword').value.trim();
  state.page = 1;
  load();
});

async function load() {
  const rows = $('#rows');
  const empty = $('#empty');
  try {
    const params = new URLSearchParams({ page: String(state.page), pageSize: '20' });
    if (state.status) params.set('status', state.status);
    if (state.keyword) params.set('keyword', state.keyword);
    const payload = await api.getRaw(`/api/admin/users?${params.toString()}`);
    rows.replaceChildren();
    if (!payload.data.length) {
      empty.classList.remove('hidden');
      empty.textContent = '暂无用户';
      $('#total-label').textContent = '';
      $('#pagination').replaceChildren();
      return;
    }
    empty.classList.add('hidden');
    $('#total-label').textContent = `共 ${payload.meta.total} 条`;
    for (const user of payload.data) rows.append(renderRow(user));
    renderPagination($('#pagination'), payload.meta, (page) => {
      state.page = page;
      load();
    });
  } catch (error) {
    empty.classList.remove('hidden');
    empty.textContent = error.message;
  }
}

function renderRow(user) {
  const tr = document.createElement('tr');
  tr.append(el('td', '', user.nickname));
  tr.append(el('td', '', user.studentId));
  tr.append(el('td', '', user.email));
  tr.append(el('td', '', `${DEGREE_LABELS[user.degree] || user.degree} · ${user.enrollYear}`));
  const status = document.createElement('td');
  status.append(statusBadge(user.status));
  tr.append(status);
  tr.append(el('td', '', formatDate(user.createdAt)));

  const actions = el('td', 'actions');
  if (user.status === 'active') {
    const change = el('button', 'btn btn-sm btn-ghost', '变更学校');
    change.type = 'button';
    change.addEventListener('click', () => changeSchool(user));
    const reset = el('button', 'btn btn-sm btn-ghost', '重置密码');
    reset.type = 'button';
    reset.addEventListener('click', () => resetPassword(user));
    const disable = el('button', 'btn btn-sm btn-danger', '停用');
    disable.type = 'button';
    disable.addEventListener('click', () => setDisabled(user, true));
    actions.append(change, reset, disable);
  } else if (user.status === 'disabled') {
    const enable = el('button', 'btn btn-sm btn-primary', '启用');
    enable.type = 'button';
    enable.addEventListener('click', () => setDisabled(user, false));
    actions.append(enable);
  } else {
    actions.append(el('span', 'muted', '—'));
  }
  tr.append(actions);
  return tr;
}

async function changeSchool(user) {
  const options = schools.filter((school) => school.status === 'active');
  if (!options.length) return toast('没有可用学校', 'error');
  const values = await formModal({
    title: `变更 ${user.nickname} 的学校`,
    fields: [
      {
        name: 'schoolId',
        label: '目标学校',
        type: 'select',
        options: options.map((school) => ({ value: school.id, label: school.name }))
      },
      { name: 'reason', label: '变更原因', type: 'textarea', required: true }
    ],
    submitText: '确认变更'
  });
  if (!values) return;
  try {
    await api.post(`/api/admin/users/${user.id}/change-school`, {
      schoolId: values.schoolId,
      reason: values.reason
    });
    toast('学校已变更，该用户需重新登录', 'success');
    await load();
  } catch (error) {
    toast(error.message, 'error');
  }
}

async function resetPassword(user) {
  if (!(await confirmDialog(`确认重置 ${user.nickname} 的密码？`, { confirmText: '重置', danger: true }))) return;
  try {
    const data = await api.post(`/api/admin/users/${user.id}/reset-password`);
    await confirmDialog(
      `临时密码：${data.tempPassword}\n\n有效期 24 小时，请线下告知用户，用户首次登录后必须修改。`,
      { title: '密码已重置', confirmText: '我已记录' }
    );
    await load();
  } catch (error) {
    toast(error.message, 'error');
  }
}

async function setDisabled(user, disabled) {
  const action = disabled ? '停用' : '启用';
  if (!(await confirmDialog(`确认${action} ${user.nickname}？`, { confirmText: action, danger: disabled }))) return;
  try {
    await api.post(`/api/admin/users/${user.id}/${disabled ? 'disable' : 'enable'}`);
    toast(`已${action}`, 'success');
    await load();
  } catch (error) {
    toast(error.message, 'error');
  }
}
