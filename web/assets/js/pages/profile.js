import { api } from '../api.js';
import { mountUserNav } from '../auth.js';
import {
  $, DEGREE_LABELS, SECTION_LABELS, el, renderEmpty, setLoading,
  showFormErrors, showNotice, statusBadge, timeAgo, toast
} from '../ui.js';

let currentUser = null;

const navUser = await mountUserNav('profile');

if (navUser) {
  await loadProfile();
  await loadMyExams();
  await loadMyPosts();
}

async function loadProfile() {
  try {
    const data = await api.get('/api/me');
    currentUser = data.user;
    const user = data.user;
    $('#profile-avatar').textContent = Array.from(user.nickname || '我')[0] || '我';
    $('#profile-nick').textContent = user.nickname;
    $('#profile-sid').textContent = `${user.schoolName} · ${DEGREE_LABELS[user.degree] || user.degree} · ${user.enrollYear} 级`;
    $('#stat-uploads').textContent = String(data.stats.uploadCount);
    $('#stat-posts').textContent = String(data.stats.postCount);

    $('#nickname').value = user.nickname || '';
    $('#school').value = user.schoolName || '';
    $('#student-id').value = user.studentId || '';
    $('#email').value = user.email || '';
    $('#degree').value = DEGREE_LABELS[user.degree] || user.degree;
    $('#enroll-year').value = `${user.enrollYear} 年`;
    $('#college').value = user.college || '';
    $('#bio').value = user.bio || '';
  } catch (error) {
    showNotice($('#notice'), error.message, 'danger');
  }
}

$('#profile-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  showFormErrors(event.currentTarget, {});
  const submit = $('#save-profile');
  setLoading(submit, true, '保存中…');
  try {
    const data = await api.patch('/api/me', {
      nickname: $('#nickname').value.trim(),
      college: $('#college').value.trim(),
      bio: $('#bio').value.trim()
    });
    currentUser = data.user;
    toast('资料已保存', 'success');
    window.setTimeout(() => window.location.reload(), 500);
  } catch (error) {
    if (error.details?.fields) showFormErrors(event.currentTarget, error.details.fields);
    showNotice($('#notice'), error.message, 'danger');
  } finally {
    setLoading(submit, false);
  }
});

$('#password-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  showFormErrors(form, {});
  const data = {
    currentPassword: form.currentPassword.value,
    newPassword: form.newPassword.value,
    confirmPassword: form.confirmPassword.value
  };
  if (data.newPassword !== data.confirmPassword) {
    showFormErrors(form, { confirmPassword: '两次输入的密码不一致' });
    return;
  }
  const submit = $('#save-password');
  setLoading(submit, true, '更新中…');
  try {
    await api.post('/api/me/password', data);
    form.reset();
    toast('密码已更新，其他设备需要重新登录', 'success');
  } catch (error) {
    if (error.details?.fields) showFormErrors(form, error.details.fields);
    showNotice($('#notice'), error.message, 'danger');
  } finally {
    setLoading(submit, false);
  }
});

async function loadMyExams() {
  const body = $('#my-exam-body');
  const empty = $('#my-exams-empty');
  try {
    const items = await api.get('/api/me/exams?page=1&pageSize=50');
    body.replaceChildren();
    if (!items.length) {
      empty.classList.remove('hidden');
      return;
    }
    empty.classList.add('hidden');
    for (const exam of items) {
      const tr = document.createElement('tr');
      const title = document.createElement('td');
      title.append(el('b', '', exam.title));
      if (exam.rejectReason) title.append(el('div', 'file-meta', `原因：${exam.rejectReason}`));
      const status = document.createElement('td');
      status.append(statusBadge(exam.status));
      const time = el('td', '', timeAgo(exam.createdAt));
      const actions = el('td', 'actions');
      const download = el('a', 'btn btn-sm btn-ghost', '下载');
      download.href = `/api/exams/${exam.id}/download`;
      actions.append(download);
      tr.append(title, status, time, actions);
      body.append(tr);
    }
  } catch (error) {
    renderEmpty(empty, error.message);
  }
}

async function loadMyPosts() {
  const host = $('#my-posts-list');
  const empty = $('#my-posts-empty');
  try {
    const items = await api.get('/api/me/posts?page=1&pageSize=50');
    host.replaceChildren();
    if (!items.length) {
      empty.classList.remove('hidden');
      return;
    }
    empty.classList.add('hidden');
    for (const post of items) {
      const item = el('div', 'list-item');
      const body = el('div', 'grow');
      const title = el('div', 'row-between');
      title.append(el('b', '', post.title));
      title.append(el('span', 'tag', SECTION_LABELS[post.section] || post.section));
      body.append(title);
      body.append(el('div', 'meta', timeAgo(post.createdAt)));
      item.append(body);
      host.append(item);
    }
  } catch (error) {
    renderEmpty(empty, error.message);
  }
}
