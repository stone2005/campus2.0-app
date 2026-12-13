import { api } from '../api.js';
import { mountUserNav } from '../auth.js';
import {
  $, SECTION_LABELS, el, hideNotice, renderEmpty, renderPagination, setLoading,
  showFormErrors, showNotice, timeAgo
} from '../ui.js';

const state = { section: '', page: 1 };
const sections = [
  { value: '', label: '🏷️ 全部' },
  { value: 'second_hand', label: '🛒 二手交易' },
  { value: 'lost_found', label: '🔍 失物招领' },
  { value: 'study', label: '📖 学习交流' },
  { value: 'club', label: '🎪 社团活动' }
];

const user = await mountUserNav('community');
if (user) {
  renderSections();
  await loadPosts();
}

function renderSections() {
  const host = $('#section-nav');
  host.replaceChildren();
  for (const section of sections) {
    const link = el('a', state.section === section.value ? 'active' : '', section.label);
    link.href = '#';
    link.addEventListener('click', (event) => {
      event.preventDefault();
      state.section = section.value;
      state.page = 1;
      renderSections();
      loadPosts();
    });
    host.append(link);
  }
}

async function loadPosts() {
  const feed = $('#feed');
  const empty = $('#empty');
  const title = $('#section-title');
  try {
    const params = new URLSearchParams({
      page: String(state.page),
      pageSize: '10'
    });
    if (state.section) params.set('section', state.section);
    const payload = await api.getRaw(`/api/posts?${params.toString()}`);
    const items = payload.data;
    const meta = payload.meta;
    title.textContent = state.section ? SECTION_LABELS[state.section] : '全部帖子';

    feed.replaceChildren();
    if (!items.length) {
      empty.classList.remove('hidden');
      empty.textContent = '还没有帖子，来发第一条吧';
      $('#pagination').replaceChildren();
      return;
    }
    empty.classList.add('hidden');
    for (const post of items) {
      const card = el('article', 'card post-card');
      const head = el('div', 'row-between');
      const author = el('div', 'row-between');
      author.append(el('span', 'avatar', Array.from(post.author || '匿')[0]));
      author.append(el('b', '', post.author || '匿名'));
      author.append(el('span', 'tag', SECTION_LABELS[post.section] || post.section));
      head.append(author);
      head.append(el('span', 'muted', timeAgo(post.createdAt)));
      card.append(head);
      card.append(el('h3', '', post.title));
      card.append(el('div', 'body', post.body));
      feed.append(card);
    }
    renderPagination($('#pagination'), meta, (page) => {
      state.page = page;
      loadPosts();
    });
  } catch (error) {
    feed.replaceChildren();
    empty.classList.remove('hidden');
    empty.textContent = error.message;
  }
}

const form = $('#post-form');
const notice = $('#notice');

$('#toggle-post').addEventListener('click', () => {
  form.classList.toggle('hidden');
  if (!form.classList.contains('hidden')) {
    hideNotice(notice);
    $('#post-title').focus();
  }
});
$('#cancel-post').addEventListener('click', () => {
  form.reset();
  form.classList.add('hidden');
  hideNotice(notice);
});

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  hideNotice(notice);
  showFormErrors(form, {});
  const data = {
    section: $('#post-section').value,
    title: $('#post-title').value.trim(),
    body: $('#post-body').value.trim()
  };
  const fields = {};
  if (!data.section) fields.section = '请选择版块';
  if (data.title.length < 2 || data.title.length > 60) fields.title = '标题需 2-60 个字';
  if (!data.body) fields.body = '请填写正文';
  if (Object.keys(fields).length) {
    showFormErrors(form, fields);
    return;
  }

  const submit = $('#submit-post');
  setLoading(submit, true, '发布中…');
  try {
    await api.post('/api/posts', data);
    form.reset();
    form.classList.add('hidden');
    state.section = '';
    state.page = 1;
    renderSections();
    await loadPosts();
  } catch (error) {
    if (error.details?.fields) showFormErrors(form, error.details.fields);
    showNotice(notice, error.message, 'danger');
  } finally {
    setLoading(submit, false);
  }
});
