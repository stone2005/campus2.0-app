export function $(selector, root = document) { return root.querySelector(selector); }
export function $$(selector, root = document) { return Array.from(root.querySelectorAll(selector)); }

export function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = String(text);
  return node;
}

export function toast(message, type = 'info', timeout = 3200) {
  let wrap = $('#toast-wrap');
  if (!wrap) {
    wrap = el('div', 'toast-wrap');
    wrap.id = 'toast-wrap';
    document.body.append(wrap);
  }
  const item = el('div', `toast ${type}`, message);
  wrap.append(item);
  window.setTimeout(() => item.remove(), timeout);
}

export function formatDate(value) {
  if (!value) return '-';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleString('zh-CN', {
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit'
  });
}

export function timeAgo(value) {
  if (!value) return '';
  const date = new Date(value);
  const diff = Date.now() - date.getTime();
  if (diff < 60 * 1000) return '刚刚';
  if (diff < 60 * 60 * 1000) return `${Math.floor(diff / 60000)} 分钟前`;
  if (diff < 24 * 60 * 60 * 1000) return `${Math.floor(diff / 3600000)} 小时前`;
  return formatDate(value);
}

const STATUS_LABELS = {
  pending: '待审核',
  approved: '已通过',
  rejected: '已驳回',
  active: '正常',
  disabled: '已停用',
  published: '已发布',
  deleted: '已删除'
};

const STATUS_CLASSES = {
  pending: 'status-pending',
  approved: 'status-approved',
  rejected: 'status-rejected',
  active: 'status-active',
  disabled: 'status-disabled',
  published: 'status-published',
  deleted: 'status-deleted'
};

export function statusBadge(status) {
  return el('span', `status ${STATUS_CLASSES[status] || ''}`, STATUS_LABELS[status] || status);
}

export const SECTION_LABELS = {
  second_hand: '二手交易',
  lost_found: '失物招领',
  study: '学习交流',
  club: '社团活动'
};

export const DEGREE_LABELS = {
  bachelor: '本科',
  master: '硕士',
  phd: '博士'
};

export function clearFormErrors(form) {
  $$('.field.invalid', form).forEach((field) => {
    field.classList.remove('invalid');
    const tip = $('.error-text', field);
    if (tip) tip.textContent = '';
  });
}

export function showFormErrors(form, fields = {}) {
  clearFormErrors(form);
  for (const [name, message] of Object.entries(fields || {})) {
    const input = form.querySelector(`[name="${name}"]`);
    if (!input) continue;
    const field = input.closest('.field');
    if (!field) continue;
    field.classList.add('invalid');
    const tip = $('.error-text', field);
    if (tip) tip.textContent = message;
  }
}

export function showNotice(container, message, type = 'info') {
  container.textContent = message;
  container.className = `notice ${type}`;
  container.classList.remove('hidden');
}

export function hideNotice(container) {
  container.classList.add('hidden');
  container.textContent = '';
}

export function setLoading(button, loading, text = '处理中…') {
  if (!button) return;
  if (loading) {
    button.dataset.originalText = button.textContent;
    button.disabled = true;
    button.textContent = text;
  } else {
    button.disabled = false;
    button.textContent = button.dataset.originalText || button.textContent;
  }
}

export function renderEmpty(container, message = '暂无数据') {
  container.replaceChildren();
  container.append(el('div', 'empty-state', message));
}

export function renderPagination(container, meta, onPage) {
  container.replaceChildren();
  if (!meta || meta.totalPages <= 1) return;
  const previous = el('button', 'page-btn', '‹');
  previous.disabled = meta.page <= 1;
  previous.addEventListener('click', () => onPage(meta.page - 1));
  container.append(previous);

  const pages = [];
  for (let i = 1; i <= meta.totalPages; i += 1) {
    if (i === 1 || i === meta.totalPages || Math.abs(i - meta.page) <= 1) pages.push(i);
    else if (pages[pages.length - 1] !== '…') pages.push('…');
  }
  for (const page of pages) {
    if (page === '…') {
      container.append(el('span', 'muted', '…'));
      continue;
    }
    const button = el('button', `page-btn ${page === meta.page ? 'active' : ''}`, String(page));
    button.addEventListener('click', () => onPage(page));
    container.append(button);
  }

  const next = el('button', 'page-btn', '›');
  next.disabled = meta.page >= meta.totalPages;
  next.addEventListener('click', () => onPage(meta.page + 1));
  container.append(next);
}

export function confirmDialog(message, { title = '请确认', confirmText = '确定', danger = false } = {}) {
  return new Promise((resolve) => {
    const overlay = el('div', 'modal-overlay');
    const modal = el('div', 'modal');
    modal.append(el('h3', '', title));
    modal.append(el('p', 'muted', message));
    const actions = el('div', 'modal-actions');
    const cancel = el('button', 'btn btn-ghost', '取消');
    const ok = el('button', `btn ${danger ? 'btn-danger' : 'btn-primary'}`, confirmText);
    actions.append(cancel, ok);
    modal.append(actions);
    overlay.append(modal);
    document.body.append(overlay);
    const close = (value) => {
      overlay.remove();
      resolve(value);
    };
    cancel.addEventListener('click', () => close(false));
    ok.addEventListener('click', () => close(true));
    overlay.addEventListener('click', (event) => {
      if (event.target === overlay) close(false);
    });
  });
}

export function formModal({ title, fields = [], submitText = '提交', danger = false }) {
  return new Promise((resolve) => {
    const overlay = el('div', 'modal-overlay');
    const modal = el('div', 'modal');
    modal.append(el('h3', '', title));
    const form = el('form');
    for (const field of fields) {
      const wrap = el('div', 'field');
      const label = el('label', '', field.label || field.name);
      wrap.append(label);
      let input;
      if (field.type === 'select') {
        input = el('select');
        for (const option of field.options || []) {
          const opt = el('option', '', option.label ?? option.value);
          opt.value = option.value;
          input.append(opt);
        }
        if (field.value !== undefined) input.value = field.value;
      } else if (field.type === 'textarea') {
        input = el('textarea');
        input.value = field.value || '';
      } else {
        input = el('input');
        input.type = field.type || 'text';
        input.value = field.value || '';
      }
      input.name = field.name;
      if (field.placeholder) input.placeholder = field.placeholder;
      if (field.required) input.required = true;
      wrap.append(input);
      form.append(wrap);
    }
    const actions = el('div', 'modal-actions');
    const cancel = el('button', 'btn btn-ghost', '取消');
    cancel.type = 'button';
    const ok = el('button', `btn ${danger ? 'btn-danger' : 'btn-primary'}`, submitText);
    ok.type = 'submit';
    actions.append(cancel, ok);
    form.append(actions);
    modal.append(form);
    overlay.append(modal);
    document.body.append(overlay);

    const close = (value) => {
      overlay.remove();
      resolve(value);
    };
    cancel.addEventListener('click', () => close(null));
    overlay.addEventListener('click', (event) => {
      if (event.target === overlay) close(null);
    });
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      const values = {};
      for (const field of fields) values[field.name] = form.elements[field.name].value;
      close(values);
    });
  });
}

export function debounce(fn, wait = 300) {
  let timer = null;
  return (...args) => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => fn(...args), wait);
  };
}
