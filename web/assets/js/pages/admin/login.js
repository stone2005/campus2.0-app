import { api } from '../../api.js';
import { $, hideNotice, setLoading, showFormErrors, showNotice } from '../../ui.js';

const notice = $('#notice');
const panels = ['login-panel', 'totp-panel', 'setup-panel', 'recovery-verify-panel', 'recovery-codes-panel'];

function showPanel(id) {
  for (const panel of panels) {
    document.getElementById(panel).classList.toggle('hidden', panel !== id);
  }
}

async function loadInitialState() {
  try {
    const state = await api.get('/api/admin/auth/me');
    if (state.stage === 'active') {
      window.location.replace('/admin/index.html');
      return;
    }
    if (state.stage === 'setup_required' || state.stage === 'recovery_reset') {
      showPanel('setup-panel');
      await loadSetup();
      return;
    }
    if (state.stage === 'totp_required') {
      showPanel('totp-panel');
      $('#totp-code').focus();
    }
  } catch {
    showPanel('login-panel');
  }
}

async function loadSetup() {
  try {
    const data = await api.post('/api/admin/auth/setup');
    $('#setup-qr').src = data.qrDataUrl;
    $('#setup-key').textContent = data.manualKey;
    $('#setup-code').focus();
  } catch (error) {
    showNotice(notice, error.message, 'danger');
    showPanel('login-panel');
  }
}

$('#login-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  hideNotice(notice);
  const submit = $('#login-submit');
  setLoading(submit, true, '登录中…');
  try {
    const data = await api.post('/api/admin/auth/login', {
      username: event.currentTarget.username.value.trim(),
      password: event.currentTarget.password.value
    });
    if (data.stage === 'setup_required') {
      showPanel('setup-panel');
      await loadSetup();
    } else {
      showPanel('totp-panel');
      $('#totp-code').focus();
    }
  } catch (error) {
    showNotice(notice, error.message, 'danger');
  } finally {
    setLoading(submit, false);
  }
});

$('#totp-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  hideNotice(notice);
  const submit = $('#totp-submit');
  setLoading(submit, true, '验证中…');
  try {
    await api.post('/api/admin/auth/totp', { code: event.currentTarget.code.value.trim() });
    window.location.replace('/admin/index.html');
  } catch (error) {
    showNotice(notice, error.message, 'danger');
  } finally {
    setLoading(submit, false);
  }
});

$('#setup-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  hideNotice(notice);
  const form = event.currentTarget;
  showFormErrors(form, {});
  const data = {
    code: form.code.value.trim(),
    newPassword: form.newPassword.value,
    confirmPassword: form.confirmPassword.value
  };
  if (data.newPassword !== data.confirmPassword) {
    showFormErrors(form, { confirmPassword: '两次输入的密码不一致' });
    return;
  }
  const submit = $('#setup-submit');
  setLoading(submit, true, '绑定中…');
  try {
    const result = await api.post('/api/admin/auth/setup/complete', data);
    $('#recovery-codes').textContent = (result.recoveryCodes || []).join('\n');
    showPanel('recovery-codes-panel');
  } catch (error) {
    if (error.details?.fields) showFormErrors(form, error.details.fields);
    showNotice(notice, error.message, 'danger');
  } finally {
    setLoading(submit, false);
  }
});

$('#show-recovery').addEventListener('click', (event) => {
  event.preventDefault();
  hideNotice(notice);
  $('#recovery-username').value = $('#username').value;
  showPanel('recovery-verify-panel');
  $('#recovery-username').focus();
});

function backToLogin(event) {
  event.preventDefault();
  hideNotice(notice);
  showPanel('login-panel');
  $('#password').focus();
}

$('#back-login').addEventListener('click', backToLogin);
$('#totp-back').addEventListener('click', backToLogin);
$('#setup-back').addEventListener('click', backToLogin);

$('#recovery-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  hideNotice(notice);
  const submit = $('#recovery-submit');
  setLoading(submit, true, '验证中…');
  try {
    await api.post('/api/admin/auth/recovery/verify', {
      username: event.currentTarget.username.value.trim(),
      recoveryCode: event.currentTarget.recoveryCode.value.trim()
    });
    showPanel('setup-panel');
    await loadSetup();
  } catch (error) {
    showNotice(notice, error.message, 'danger');
  } finally {
    setLoading(submit, false);
  }
});

loadInitialState();
