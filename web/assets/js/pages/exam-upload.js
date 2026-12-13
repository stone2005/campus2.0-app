import { api } from '../api.js';
import { mountUserNav } from '../auth.js';
import {
  $, el, hideNotice, renderEmpty, setLoading, showFormErrors, showNotice, statusBadge, timeAgo
} from '../ui.js';

const user = await mountUserNav('exams');
const form = $('#exam-form');
const notice = $('#notice');
const submit = $('#submit');
const fileInput = $('#file');
const fileLabel = $('#file-label');
const progressWrap = $('#progress-wrap');
const progress = $('#progress');

if (user) await loadMyExams();

fileInput.addEventListener('change', () => {
  const file = fileInput.files?.[0];
  if (!file) {
    fileLabel.textContent = '📎 点击选择文件（PDF / JPG / PNG，≤20MB）';
    return;
  }
  fileLabel.textContent = `📎 ${file.name}（${(file.size / 1024 / 1024).toFixed(2)} MB）`;
  if (file.size > 20 * 1024 * 1024) {
    showFormErrors(form, { file: '文件不能超过 20MB' });
  } else {
    showFormErrors(form, {});
  }
});

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  hideNotice(notice);
  showFormErrors(form, {});

  const file = fileInput.files?.[0];
  const title = $('#title').value.trim();
  const subject = $('#subject').value.trim();
  const semester = $('#semester').value;

  const fields = {};
  if (title.length < 2 || title.length > 60) fields.title = '真题名称需 2-60 个字';
  if (!file) fields.file = '请选择文件';
  if (file && file.size > 20 * 1024 * 1024) fields.file = '文件不能超过 20MB';
  if (!subject) fields.subject = '请填写科目';
  if (!semester) fields.semester = '请选择学期';
  if (Object.keys(fields).length) {
    showFormErrors(form, fields);
    return;
  }

  const data = new FormData();
  data.append('title', title);
  data.append('subject', subject);
  data.append('semester', semester);
  data.append('examType', $('#examType').value);
  data.append('hasAnswer', $('#hasAnswer').checked ? 'true' : 'false');
  data.append('file', file);

  progressWrap.classList.remove('hidden');
  progress.style.width = '0%';
  setLoading(submit, true, '上传中…');
  try {
    await api.upload('/api/exams', data, (percent) => {
      progress.style.width = `${percent}%`;
    });
    showNotice(notice, '真题已提交审核，管理员通过后本校同学即可看到。', 'good');
    form.reset();
    fileLabel.textContent = '📎 点击选择文件（PDF / JPG / PNG，≤20MB）';
    progressWrap.classList.add('hidden');
    await loadMyExams();
  } catch (error) {
    if (error.details?.fields) showFormErrors(form, error.details.fields);
    showNotice(notice, error.message, 'danger');
  } finally {
    setLoading(submit, false);
  }
});

async function loadMyExams() {
  const host = $('#my-exams');
  try {
    const items = await api.get('/api/me/exams?page=1&pageSize=50');
    if (!items.length) {
      renderEmpty(host, '还没有上传过真题');
      return;
    }
    host.replaceChildren();
    for (const exam of items) {
      const item = el('div', 'list-item');
      item.append(el('span', 'app-icon', exam.fileType === 'PDF' ? '📄' : '🖼️'));
      const body = el('div', 'grow');
      const title = el('div', 'row-between');
      title.append(el('b', '', exam.title));
      title.append(statusBadge(exam.status));
      body.append(title);
      const meta = el('div', 'meta');
      meta.textContent = `${exam.subject} · ${exam.semester} · ${timeAgo(exam.createdAt)}`;
      body.append(meta);
      if (exam.status === 'rejected' && exam.rejectReason) {
        const reason = el('div', 'notice danger mt-8', `驳回原因：${exam.rejectReason}`);
        body.append(reason);
      }
      item.append(body);

      const actions = el('div');
      const download = el('a', 'btn btn-sm btn-ghost', '下载');
      download.href = `/api/exams/${exam.id}/download`;
      actions.append(download);
      item.append(actions);
      host.append(item);
    }
  } catch (error) {
    renderEmpty(host, error.message);
  }
}
