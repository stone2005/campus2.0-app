import { api } from '../../api.js';
import { mountAdminChrome } from '../../admin.js';
import {
  $, confirmDialog, el, formModal, formatDate, renderPagination, statusBadge, toast
} from '../../ui.js';

const state = { page: 1, status: 'pending', subject: '', semester: '' };

const chrome = await mountAdminChrome('exams');
if (chrome) await load();

$('#search').addEventListener('click', () => {
  state.status = $('#status-filter').value;
  state.subject = $('#subject-filter').value.trim();
  state.semester = $('#semester-filter').value.trim();
  state.page = 1;
  load();
});

async function load() {
  const rows = $('#rows');
  const empty = $('#empty');
  try {
    const params = new URLSearchParams({ page: String(state.page), pageSize: '20' });
    if (state.status) params.set('status', state.status);
    if (state.subject) params.set('subject', state.subject);
    if (state.semester) params.set('semester', state.semester);
    const payload = await api.getRaw(`/api/admin/exams?${params.toString()}`);
    rows.replaceChildren();
    if (!payload.data.length) {
      empty.classList.remove('hidden');
      empty.textContent = '暂无真题';
      $('#total-label').textContent = '';
      $('#pagination').replaceChildren();
      return;
    }
    empty.classList.add('hidden');
    $('#total-label').textContent = `共 ${payload.meta.total} 份`;
    for (const exam of payload.data) rows.append(renderRow(exam));
    renderPagination($('#pagination'), payload.meta, (page) => {
      state.page = page;
      load();
    });
  } catch (error) {
    empty.classList.remove('hidden');
    empty.textContent = error.message;
  }
}

function renderRow(exam) {
  const tr = document.createElement('tr');
  const title = document.createElement('td');
  title.append(el('b', '', exam.title));
  if (exam.rejectReason) title.append(el('div', 'file-meta', `驳回：${exam.rejectReason}`));
  tr.append(title);
  tr.append(el('td', '', `${exam.subject} · ${exam.semester}`));
  tr.append(el('td', '', exam.uploader || '匿名'));
  tr.append(el('td', '', exam.fileType));
  const status = document.createElement('td');
  status.append(statusBadge(exam.status));
  tr.append(status);
  tr.append(el('td', '', formatDate(exam.createdAt)));

  const actions = el('td', 'actions');
  const download = el('a', 'btn btn-sm btn-ghost', '下载');
  download.href = `/api/admin/exams/${exam.id}/download`;
  actions.append(download);

  if (['pending', 'rejected'].includes(exam.status)) {
    const approve = el('button', 'btn btn-sm btn-primary', '通过');
    approve.type = 'button';
    approve.addEventListener('click', async () => {
      if (!(await confirmDialog(`确认通过「${exam.title}」？`, { confirmText: '通过' }))) return;
      try {
        await api.post(`/api/admin/exams/${exam.id}/approve`);
        toast('已通过', 'success');
        await load();
      } catch (error) {
        toast(error.message, 'error');
      }
    });
    actions.append(approve);
  }
  if (['pending', 'approved'].includes(exam.status)) {
    const reject = el('button', 'btn btn-sm btn-danger', '驳回/下架');
    reject.type = 'button';
    reject.addEventListener('click', async () => {
      const values = await formModal({
        title: `驳回「${exam.title}」`,
        fields: [{ name: 'reason', label: '审核意见', type: 'textarea', required: true }],
        submitText: '确认驳回',
        danger: true
      });
      if (!values) return;
      try {
        await api.post(`/api/admin/exams/${exam.id}/reject`, { reason: values.reason });
        toast('已驳回', 'success');
        await load();
      } catch (error) {
        toast(error.message, 'error');
      }
    });
    actions.append(reject);
  }
  tr.append(actions);
  return tr;
}
