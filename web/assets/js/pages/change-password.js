import { api } from '../api.js';
import { $, hideNotice, setLoading, showFormErrors, showNotice, toast } from '../ui.js';

const form = $('#password-form');
const notice = $('#notice');
const submit = $('#submit');

(async () => {
  try {
    await api.get('/api/auth/me');
  } catch (error) {
    if (error.status === 401) window.location.replace('/login.html');
  }
})();

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  hideNotice(notice);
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
  if (!/^(?=.*[A-Za-z])(?=.*\d).{8,20}$/.test(data.newPassword)) {
    showFormErrors(form, { newPassword: '密码需 8-20 位且同时包含字母和数字' });
    return;
  }

  setLoading(submit, true, '更新中…');
  try {
    await api.post('/api/me/password', data);
    toast('密码已更新', 'success');
    window.setTimeout(() => window.location.replace('/index.html'), 600);
  } catch (error) {
    if (error.details?.fields) showFormErrors(form, error.details.fields);
    showNotice(notice, error.message, 'danger');
  } finally {
    setLoading(submit, false);
  }
});
