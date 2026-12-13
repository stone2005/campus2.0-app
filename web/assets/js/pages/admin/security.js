import { api } from '../../api.js';
import { mountAdminChrome } from '../../admin.js';
import {
  $, hideNotice, setLoading, showFormErrors, showNotice, toast
} from '../../ui.js';

const chrome = await mountAdminChrome('security');
const notice = $('#notice');

if (chrome) {
  $('#password-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    hideNotice(notice);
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
    const submit = $('#password-submit');
    setLoading(submit, true, '更新中…');
    try {
      await api.post('/api/admin/auth/change-password', data);
      form.reset();
      toast('密码已更新，其他会话已失效', 'success');
    } catch (error) {
      if (error.details?.fields) showFormErrors(form, error.details.fields);
      showNotice(notice, error.message, 'danger');
    } finally {
      setLoading(submit, false);
    }
  });

  $('#codes-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    hideNotice(notice);
    const submit = $('#codes-submit');
    setLoading(submit, true, '生成中…');
    try {
      const data = await api.post('/api/admin/auth/recovery-codes', {
        code: event.currentTarget.code.value.trim()
      });
      const result = $('#codes-result');
      result.textContent = (data.recoveryCodes || []).join('\n');
      result.classList.remove('hidden');
      event.currentTarget.reset();
    } catch (error) {
      showNotice(notice, error.message, 'danger');
    } finally {
      setLoading(submit, false);
    }
  });

  $('#rebind-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    hideNotice(notice);
    const form = event.currentTarget;
    const submit = $('#rebind-submit');
    setLoading(submit, true, '生成中…');
    try {
      const data = await api.post('/api/admin/auth/totp/rebind', {
        currentPassword: form.currentPassword.value,
        code: form.code.value.trim()
      });
      $('#rebind-qr').src = data.qrDataUrl;
      $('#rebind-key').textContent = data.manualKey;
      $('#rebind-setup').classList.remove('hidden');
      form.reset();
    } catch (error) {
      showNotice(notice, error.message, 'danger');
    } finally {
      setLoading(submit, false);
    }
  });

  $('#rebind-complete-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    hideNotice(notice);
    const submit = $('#rebind-complete-submit');
    setLoading(submit, true, '绑定中…');
    try {
      await api.post('/api/admin/auth/totp/rebind/complete', {
        code: event.currentTarget.code.value.trim()
      });
      $('#rebind-setup').classList.add('hidden');
      event.currentTarget.reset();
      toast('已重新绑定身份验证器', 'success');
    } catch (error) {
      showNotice(notice, error.message, 'danger');
    } finally {
      setLoading(submit, false);
    }
  });
}
