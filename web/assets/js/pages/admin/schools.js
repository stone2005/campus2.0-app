import { api } from '../../api.js';
import { mountAdminChrome } from '../../admin.js';
import {
  $, confirmDialog, el, formModal, setLoading, statusBadge, toast
} from '../../ui.js';

const chrome = await mountAdminChrome('schools');
if (chrome) await load();

$('#school-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const submit = $('#school-submit');
  const domains = $('#school-domains').value.split(',').map((item) => item.trim()).filter(Boolean);
  if (!domains.length) return toast('请填写至少一个邮箱后缀', 'error');

  setLoading(submit, true, '新增中…');
  try {
    await api.post('/api/admin/schools', {
      name: $('#school-name').value.trim(),
      code: $('#school-code').value.trim(),
      emailDomains: domains
    });
    form.reset();
    toast('学校已新增', 'success');
    await load();
  } catch (error) {
    toast(error.message, 'error');
  } finally {
    setLoading(submit, false);
  }
});

async function load() {
  const rows = $('#rows');
  try {
    const schools = await api.get('/api/admin/schools');
    rows.replaceChildren();
    for (const school of schools) rows.append(renderRow(school));
  } catch (error) {
    toast(error.message, 'error');
  }
}

function renderRow(school) {
  const tr = document.createElement('tr');
  tr.append(el('td', '', school.name));
  tr.append(el('td', '', school.code));
  tr.append(el('td', '', (school.emailDomains || []).join(', ') || '未配置'));
  tr.append(el('td', '', `${school.counts.users} / ${school.counts.apps} / ${school.counts.exams} / ${school.counts.posts}`));
  const status = document.createElement('td');
  status.append(statusBadge(school.status));
  tr.append(status);

  const actions = el('td', 'actions');
  const edit = el('button', 'btn btn-sm btn-ghost', '编辑');
  edit.type = 'button';
  edit.addEventListener('click', async () => {
    const values = await formModal({
      title: `编辑 ${school.name}`,
      fields: [
        { name: 'name', label: '学校名称', value: school.name },
        {
          name: 'emailDomains',
          label: '邮箱后缀（逗号分隔）',
          value: (school.emailDomains || []).join(', ')
        }
      ],
      submitText: '保存'
    });
    if (!values) return;
    try {
      await api.patch(`/api/admin/schools/${school.id}`, {
        name: values.name.trim(),
        emailDomains: values.emailDomains.split(',').map((item) => item.trim()).filter(Boolean)
      });
      toast('学校已更新', 'success');
      await load();
    } catch (error) {
      toast(error.message, 'error');
    }
  });
  actions.append(edit);

  if (school.status === 'active') {
    const disable = el('button', 'btn btn-sm btn-danger', '停用');
    disable.type = 'button';
    disable.addEventListener('click', async () => {
      if (!(await confirmDialog(`停用 ${school.name}？该校用户将无法登录。`, { confirmText: '停用', danger: true }))) return;
      try {
        await api.post(`/api/admin/schools/${school.id}/disable`);
        toast('学校已停用', 'success');
        await load();
      } catch (error) {
        toast(error.message, 'error');
      }
    });
    actions.append(disable);
  } else {
    const enable = el('button', 'btn btn-sm btn-primary', '启用');
    enable.type = 'button';
    enable.addEventListener('click', async () => {
      try {
        await api.post(`/api/admin/schools/${school.id}/enable`);
        toast('学校已启用', 'success');
        await load();
      } catch (error) {
        toast(error.message, 'error');
      }
    });
    actions.append(enable);
  }
  tr.append(actions);
  return tr;
}
