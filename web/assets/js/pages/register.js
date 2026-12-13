import { api } from '../api.js';
import { $, hideNotice, setLoading, showFormErrors, showNotice } from '../ui.js';

const form = $('#register-form');
const notice = $('#notice');
const submit = $('#submit');
const schoolSelect = $('#schoolId');
const emailInput = $('#email');
const emailHint = $('#email-hint');
let schools = [];

function selectedSchool() {
  return schools.find((school) => String(school.id) === String(schoolSelect.value));
}

function updateEmailHint() {
  const school = selectedSchool();
  if (!school) {
    emailHint.textContent = '请先选择学校';
    return;
  }
  const domain = school.emailDomains?.[0];
  emailHint.textContent = domain ? `仅接受 @${domain} 后缀的校园邮箱` : '该校暂未配置邮箱后缀';
  emailInput.placeholder = domain ? `如 alice@${domain}` : '请使用学校邮箱';
}

async function loadSchools() {
  try {
    schools = await api.get('/api/schools');
    schoolSelect.replaceChildren();
    for (const school of schools) {
      const option = document.createElement('option');
      option.value = school.id;
      option.textContent = school.name;
      schoolSelect.append(option);
    }
    if (!schools.length) {
      showNotice(notice, '暂无可注册学校，请联系管理员配置学校邮箱后缀', 'warn');
      submit.disabled = true;
    }
    updateEmailHint();
  } catch (error) {
    showNotice(notice, error.message, 'danger');
  }
}

schoolSelect.addEventListener('change', updateEmailHint);

function validateClient(data) {
  const fields = {};
  if (!data.schoolId) fields.schoolId = '请选择学校';
  if (!/^\d{6,20}$/.test(data.studentId)) fields.studentId = '学号需为 6-20 位数字';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)) fields.email = '邮箱格式不正确';
  if (data.nickname.length < 2 || data.nickname.length > 16) fields.nickname = '昵称需 2-16 个字符';
  if (!/^(?=.*[A-Za-z])(?=.*\d).{8,20}$/.test(data.password)) fields.password = '密码需 8-20 位且同时包含字母和数字';
  if (data.password !== data.confirmPassword) fields.confirmPassword = '两次输入的密码不一致';
  if (!data.agreed) fields.agreed = '请先阅读并同意协议';
  return fields;
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  hideNotice(notice);
  showFormErrors(form, {});

  const data = {
    schoolId: schoolSelect.value,
    degree: form.degree.value,
    enrollYear: Number(form.enrollYear.value),
    studentId: form.studentId.value.trim(),
    email: emailInput.value.trim(),
    nickname: form.nickname.value.trim(),
    password: form.password.value,
    confirmPassword: form.confirmPassword.value,
    agreed: form.agreed.checked
  };

  const fields = validateClient(data);
  if (Object.keys(fields).length) {
    showFormErrors(form, fields);
    showNotice(notice, '请检查表单中的错误', 'warn');
    return;
  }

  setLoading(submit, true, '提交中…');
  try {
    const result = await api.post('/api/auth/register', data);
    showNotice(notice, result.message || '注册已提交，请等待管理员审核', 'good');
    form.reset();
    updateEmailHint();
  } catch (error) {
    if (error.details?.fields) showFormErrors(form, error.details.fields);
    showNotice(notice, error.message, 'danger');
  } finally {
    setLoading(submit, false);
  }
});

loadSchools();
