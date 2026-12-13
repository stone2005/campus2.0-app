import { api } from '../api.js';
import { mountUserNav } from '../auth.js';
import { el, renderEmpty, timeAgo } from '../ui.js';

const user = await mountUserNav('home');
if (user) {
  try {
    const data = await api.get('/api/home');
    document.getElementById('hero-sub').textContent =
      `小工具、真题、同学圈——都在 ${data.school.name} · ${user.nickname}`;

    renderApps(data.apps);
    renderExams(data.exams);
    renderPosts(data.posts);
  } catch (error) {
    document.getElementById('hero-sub').textContent = error.message;
  }
}

function renderApps(apps) {
  const host = document.getElementById('home-apps');
  if (!apps.length) return renderEmpty(host, '暂无应用');
  host.replaceChildren();
  for (const app of apps) {
    const item = el('div', 'list-item');
    item.append(el('span', 'app-icon', '🧭'));
    const body = el('div', 'grow');
    body.append(el('h3', '', app.name));
    const meta = el('div', 'meta');
    meta.textContent = app.description;
    body.append(meta);
    item.append(body);
    host.append(item);
  }
}

function renderExams(exams) {
  const host = document.getElementById('home-exams');
  if (!exams.length) return renderEmpty(host, '暂无已审核真题');
  host.replaceChildren();
  for (const exam of exams) {
    const item = el('div', 'list-item');
    item.append(el('span', 'app-icon', exam.fileType === 'PDF' ? '📄' : '🖼️'));
    const body = el('div', 'grow');
    body.append(el('h3', '', exam.title));
    const meta = el('div', 'meta');
    meta.textContent = `${exam.subject} · ${exam.semester} · ${exam.uploader || '匿名'}`;
    body.append(meta);
    item.append(body);
    host.append(item);
  }
}

function renderPosts(posts) {
  const host = document.getElementById('home-posts');
  if (!posts.length) return renderEmpty(host, '暂无帖子');
  host.replaceChildren();
  for (const post of posts) {
    const item = el('div', 'list-item');
    const body = el('div', 'grow');
    body.append(el('h3', '', post.title));
    const meta = el('div', 'meta');
    meta.textContent = `${post.author || '匿名'} · ${timeAgo(post.createdAt)}`;
    body.append(meta);
    item.append(body);
    host.append(item);
  }
}
