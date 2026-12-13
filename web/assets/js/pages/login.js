import { api } from '../api.js';
import { $, hideNotice, setLoading, showNotice, toast } from '../ui.js';

const form = $('#login-form');
const notice = $('#notice');
const submit = $('#submit');

(async () => {
  try {
    const data = await api.get('/api/auth/me');
    if (data.user) {
      window.location.replace(data.user.mustChangePassword ? '/change-password.html' : '/index.html');
    }
  } catch {
    // not logged in; stay on login page
  }
})();

$('#forgot').addEventListener('click', (event) => {
  event.preventDefault();
  toast('P0 阶段暂未开放邮件找回，请联系管理员重置密码', 'info');
});

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  hideNotice(notice);
  const account = form.account.value.trim();
  const password = form.password.value;
  const rememberMe = $('#remember').checked;

  if (!account || !password) {
    showNotice(notice, '请输入学号/邮箱和密码', 'warn');
    return;
  }

  setLoading(submit, true, '登录中…');
  try {
    const data = await api.post('/api/auth/login', { account, password, rememberMe });
    if (data.user.mustChangePassword) {
      window.location.replace('/change-password.html');
    } else {
      window.location.replace('/index.html');
    }
  } catch (error) {
    let message = error.message;
    if (error.code === 'USER_REJECTED') {
      message = error.details?.reason
        ? `审核未通过：${error.details.reason}，可修改资料后重新注册`
        : '审核未通过，可修改资料后重新注册';
    } else if (error.code === 'USER_PENDING') {
      message = '注册已提交，请等待管理员审核';
    }
    const type = ['USER_PENDING', 'USER_REJECTED', 'USER_DISABLED'].includes(error.code) ? 'warn' : 'danger';
    showNotice(notice, message, type);
  } finally {
    setLoading(submit, false);
  }
});
