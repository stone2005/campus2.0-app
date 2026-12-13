import { api } from '../api.js';
import { mountUserNav } from '../auth.js';
import { el, renderEmpty, renderPagination } from '../ui.js';

const state = { page: 1, subject: '', semester: '' };
let totalPages = 1;

const user = await mountUserNav('exams');
if (user) {
  await loadFilters();
  await loadExams();
}

async function loadFilters() {
  try {
    const data = await api.get('/api/exams/filters');
    const subjectSelect = document.getElementById('subject-filter');
    const semesterSelect = document.getElementById('semester-filter');
    for (const item of data.subjects) {
      const option = document.createElement('option');
      option.value = item.value;
      option.textContent = `${item.value}（${item.count}）`;
      subjectSelect.append(option);
    }
    for (const item of data.semesters) {
      const option = document.createElement('option');
      option.value = item.value;
      option.textContent = `${item.value}（${item.count}）`;
      semesterSelect.append(option);
    }
    subjectSelect.addEventListener('change', () => {
      state.subject = subjectSelect.value;
      state.page = 1;
      loadExams();
    });
    semesterSelect.addEventListener('change', () => {
      state.semester = semesterSelect.value;
      state.page = 1;
      loadExams();
    });
  } catch (error) {
    console.error(error);
  }
}

async function loadExams() {
  const body = document.getElementById('exam-body');
  const empty = document.getElementById('empty');
  try {
    const params = new URLSearchParams({
      page: String(state.page),
      pageSize: '10'
    });
    if (state.subject) params.set('subject', state.subject);
    if (state.semester) params.set('semester', state.semester);
    const payload = await api.getRaw(`/api/exams?${params.toString()}`);
    const items = payload.data;
    const meta = payload.meta;

    body.replaceChildren();
    if (!items.length) {
      empty.classList.remove('hidden');
      document.getElementById('total-label').textContent = '';
      document.getElementById('pagination').replaceChildren();
      return;
    }
    empty.classList.add('hidden');
    document.getElementById('total-label').textContent = `共 ${meta?.total ?? items.length} 份`;

    for (const exam of items) {
      const tr = document.createElement('tr');
      const title = document.createElement('td');
      title.append(el('b', '', exam.title));
      const subject = el('td', '', exam.subject);
      const semester = el('td', '', exam.semester);
      const uploader = el('td', '', exam.uploader || '匿名');
      const type = el('td', '', exam.fileType);
      const downloads = el('td', '', String(exam.downloadCount));
      const actions = el('td', 'actions');
      const download = el('a', 'btn btn-sm btn-ghost', '⬇ 下载');
      download.href = `/api/exams/${exam.id}/download`;
      actions.append(download);
      tr.append(title, subject, semester, uploader, type, downloads, actions);
      body.append(tr);
    }

    totalPages = meta?.totalPages || 1;
    renderPagination(document.getElementById('pagination'), meta, (page) => {
      if (page < 1 || page > totalPages) return;
      state.page = page;
      loadExams();
    });
  } catch (error) {
    empty.classList.remove('hidden');
    empty.textContent = error.message;
    body.replaceChildren();
  }
}
