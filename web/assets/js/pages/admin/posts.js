import { api } from '../../api.js';
import { mountAdminChrome } from '../../admin.js';
import {
  $, SECTION_LABELS, el, formModal, renderPagination, statusBadge, timeAgo, toast
} from '../../ui.js';

const state = { page: 1, section: '', status: 'published' };

const chrome = await mountAdminChrome('posts');
if (chrome) await load();

$('#search').addEventListener('click', () => {
  state.section = $('#section-filter').value;
  state.status = $('#status-filter').value;
  state.page = 1;
  load();
});

async function load() {
  const rows = $('#rows');
  const empty = $('#empty');
  try {
    const params = new URLSearchParams({ page: String(state.page), pageSize: '20' });
    if (state.section) params.set('section', state.section);
    if (state.status) params.set('status', state.status);
    const payload = await api.getRaw(`/api/admin/posts?${params.toString()}`);
    rows.replaceChildren();
    if (!payload.data.length) {
      empty.classList.remove('hidden');
      empty.textContent = '暂无帖子';
      $('#total-label').textContent = '';
      $('#pagination').replaceChildren();
      return;
    }
    empty.classList.add('hidden');
    $('#total-label').textContent = `共 ${payload.meta.total} 条`;
    for (const post of payload.data) rows.append(renderRow(post));
    renderPagination($('#pagination'), payload.meta, (page) => {
      state.page = page;
      load();
    });
  } catch (error) {
    empty.classList.remove('hidden');
    empty.textContent = error.message;
  }
}

function renderRow(post) {
  const tr = document.createElement('tr');
  tr.append(el('td', '', SECTION_LABELS[post.section] || post.section));
  const title = document.createElement('td');
  title.append(el('b', '', post.title));
  title.append(el('div', 'file-meta', post.body.slice(0, 60) + (post.body.length > 60 ? '…' : '')));
  tr.append(title);
  tr.append(el('td', '', post.author || '匿名'));
  const status = document.createElement('td');
  status.append(statusBadge(post.status));
  tr.append(status);
  tr.append(el('td', '', timeAgo(post.createdAt)));

  const actions = el('td', 'actions');
  if (post.status === 'published') {
    const del = el('button', 'btn btn-sm btn-danger', '删除');
    del.type = 'button';
    del.addEventListener('click', async () => {
      const values = await formModal({
        title: `删除帖子「${post.title}」`,
        fields: [{ name: 'reason', label: '删除原因', type: 'textarea', required: true }],
        submitText: '确认删除',
        danger: true
      });
      if (!values) return;
      try {
        await api.post(`/api/admin/posts/${post.id}/delete`, { reason: values.reason });
        toast('帖子已删除', 'success');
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
