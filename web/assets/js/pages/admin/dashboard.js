import { api } from '../../api.js';
import { mountAdminChrome } from '../../admin.js';
import { el, renderEmpty, statusBadge, timeAgo } from '../../ui.js';

const state = await mountAdminChrome('dashboard');
if (state) {
  try {
    const data = await api.get('/api/admin/dashboard');
    document.getElementById('school-label').textContent = `当前学校：${data.school.name}`;
    renderKpis(data.kpis);
    renderRegistrations(data.latestRegistrations);
    renderExams(data.latestExams);
  } catch (error) {
    document.getElementById('school-label').textContent = error.message;
  }
}

function renderKpis(kpis) {
  const host = document.getElementById('kpis');
  host.replaceChildren();
  const items = [
    ['待审核注册', kpis.pendingRegistrations],
    ['用户总数', kpis.users],
    ['应用数', kpis.apps],
    ['已审核真题', kpis.approvedExams],
    ['待审核真题', kpis.pendingExams],
    ['社区帖子', kpis.posts]
  ];
  for (const [label, value] of items) {
    const card = el('div', 'kpi-card');
    card.append(el('b', '', String(value)));
    card.append(el('span', '', label));
    host.append(card);
  }
}

function renderRegistrations(rows) {
  const host = document.getElementById('latest-registrations');
  if (!rows.length) return renderEmpty(host, '暂无待审核注册');
  host.replaceChildren();
  for (const user of rows) {
    const item = el('div', 'list-item');
    const body = el('div', 'grow');
    body.append(el('b', '', user.nickname));
    body.append(el('div', 'meta', `${user.studentId} · ${user.email}`));
    item.append(body, statusBadge(user.status));
    host.append(item);
  }
}

function renderExams(rows) {
  const host = document.getElementById('latest-exams');
  if (!rows.length) return renderEmpty(host, '暂无待审核真题');
  host.replaceChildren();
  for (const exam of rows) {
    const item = el('div', 'list-item');
    const body = el('div', 'grow');
    body.append(el('b', '', exam.title));
    body.append(el('div', 'meta', `${exam.subject} · ${exam.uploader || '匿名'} · ${timeAgo(exam.createdAt)}`));
    item.append(body, statusBadge(exam.status));
    host.append(item);
  }
}
