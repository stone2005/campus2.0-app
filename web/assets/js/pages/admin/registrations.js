import { api } from '../../api.js';
import { mountAdminChrome } from '../../admin.js';
import {
  $, DEGREE_LABELS, confirmDialog, el, formModal, formatDate, renderPagination,
  statusBadge, toast
} from '../../ui.js';

const state = { page: 1, status: 'pending', keyword: '' };

const chrome = await mountAdminChrome('registrations');
if (chrome) await load();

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
    const params = new URLSearchParams({ page: String(state.page), pageSize: '20', status: state.status });
    if (state.keyword) params.set('keyword', state.keyword);
    const payload = await api.getRaw(`/api/admin/registrations?${params.toString()}`);
    rows.replaceChildren();
    if (!payload.data.length) {
      empty.classList.remove('hidden');
      empty.textContent = '暂无注册申请';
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
  tr.append(el('td', '', formatDate(user.createdAt)));
  const status = document.createElement('td');
  status.append(statusBadge(user.status));
  tr.append(status);

  const actions = el('td', 'actions');
  if (user.status === 'pending') {
    const approve = el('button', 'btn btn-sm btn-primary', '通过');
    approve.type = 'button';
    approve.addEventListener('click', async () => {
      if (!(await confirmDialog(`确认通过 ${user.nickname} 的注册申请？`, { confirmText: '通过' }))) return;
      try {
        await api.post(`/api/admin/registrations/${user.id}/approve`);
        toast('已通过', 'success');
        await load();
      } catch (error) {
        toast(error.message, 'error');
      }
    });
    const reject = el('button', 'btn btn-sm btn-danger', '驳回');
    reject.type = 'button';
    reject.addEventListener('click', async () => {
      const values = await formModal({
        title: `驳回 ${user.nickname} 的注册`,
        fields: [{ name: 'reason', label: '驳回原因', type: 'textarea', required: true }],
        submitText: '确认驳回',
        danger: true
      });
      if (!values) return;
      try {
        await api.post(`/api/admin/registrations/${user.id}/reject`, { reason: values.reason });
        toast('已驳回', 'success');
        await load();
      } catch (error) {
        toast(error.message, 'error');
      }
    });
    actions.append(approve, reject);
  } else {
    actions.append(el('span', 'muted', '—'));
  }
  tr.append(actions);
  return tr;
}
