import puppeteer from 'puppeteer-core';
import mysql from 'mysql2/promise';
import { authenticator } from 'otplib';
import { config } from '../src/config/env.js';
import { decryptSecret } from '../src/utils/crypto.js';

const base = process.env.SMOKE_BASE_URL || 'http://127.0.0.1:8088';
const chrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

async function adminTotpSecret() {
  const connection = await mysql.createConnection({
    host: config.db.host,
    port: config.db.port,
    user: config.db.user,
    password: config.db.password,
    database: config.db.database
  });
  try {
    const [rows] = await connection.execute(
      "SELECT id, totp_secret_encrypted FROM admin_users WHERE username = 'admin' LIMIT 1"
    );
    if (!rows.length || !rows[0].totp_secret_encrypted) throw new Error('admin not initialized');
    await connection.execute('UPDATE admin_users SET last_totp_step = 0 WHERE id = ?', [rows[0].id]);
    return decryptSecret(rows[0].totp_secret_encrypted);
  } finally {
    await connection.end();
  }
}

const browser = await puppeteer.launch({
  executablePath: chrome,
  headless: true,
  defaultViewport: { width: 1440, height: 1000 },
  args: ['--no-sandbox', '--disable-gpu', '--hide-scrollbars']
});

const failures = [];
const consoleErrors = [];

function watch(page, label) {
  page.on('pageerror', (error) => failures.push(`${label} pageerror: ${error.message}`));
  page.on('requestfailed', (request) => {
    if (!request.url().includes('favicon.ico')) {
      failures.push(`${label} requestfailed: ${request.url()} ${request.failure()?.errorText}`);
    }
  });
  page.on('console', (message) => {
    if (message.type() !== 'error') return;
    const text = message.text();
    if (text.includes('Failed to load resource') && (text.includes('401') || text.includes('404'))) {
      return;
    }
    consoleErrors.push(`${label}: ${text}`);
  });
}

async function shot(page, name) {
  await page.screenshot({ path: `/tmp/campus2-${name}.png`, fullPage: true });
  console.log(`screenshot ${name}`);
}

try {
  const page = await browser.newPage();
  watch(page, 'user');

  await page.goto(`${base}/login.html`, { waitUntil: 'networkidle0' });
  await shot(page, 'login');

  await page.type('#account', 'alice@mail.sysu.edu.cn');
  await page.type('#password', 'Student123');
  await page.click('#submit');
  await page.waitForFunction(() => location.pathname.endsWith('/index.html'), { timeout: 15000 });
  await page.waitForSelector('#home-apps');
  await shot(page, 'home');

  await page.goto(`${base}/app-center.html`, { waitUntil: 'networkidle0' });
  await page.waitForSelector('.app-card', { timeout: 10000 });
  await shot(page, 'app-center');

  await page.goto(`${base}/exam-lib.html`, { waitUntil: 'networkidle0' });
  await page.waitForSelector('#exam-body tr', { timeout: 10000 });
  await shot(page, 'exam-lib');

  await page.goto(`${base}/exam-upload.html`, { waitUntil: 'networkidle0' });
  await page.waitForSelector('#exam-form');
  await shot(page, 'exam-upload');

  await page.goto(`${base}/community.html`, { waitUntil: 'networkidle0' });
  await page.waitForSelector('.post-card', { timeout: 10000 });
  await shot(page, 'community');

  await page.goto(`${base}/profile.html`, { waitUntil: 'networkidle0' });
  await page.waitForFunction(() => {
    const node = document.querySelector('#profile-nick');
    return node && node.textContent && node.textContent !== '加载中…';
  }, { timeout: 10000 });
  await shot(page, 'profile');

  const adminPage = await browser.newPage();
  watch(adminPage, 'admin');
  const secret = await adminTotpSecret();
  const code = authenticator.generate(secret);

  await adminPage.goto(`${base}/admin/login.html`, { waitUntil: 'networkidle0' });
  await shot(adminPage, 'admin-login');
  await adminPage.type('#username', 'admin');
  await adminPage.type('#password', 'AdminCampus2026');
  await adminPage.click('#login-submit');
  await adminPage.waitForSelector('#totp-panel:not(.hidden)', { timeout: 10000 });
  await adminPage.type('#totp-code', code);
  await adminPage.click('#totp-submit');
  await adminPage.waitForFunction(() => location.pathname.endsWith('/admin/index.html'), { timeout: 15000 });
  await adminPage.waitForSelector('#kpis .kpi-card');
  await shot(adminPage, 'admin-dashboard');

  const adminPages = [
    ['registrations', '/admin/registrations.html', '#rows'],
    ['users', '/admin/users.html', '#rows'],
    ['apps', '/admin/apps.html', '#app-form'],
    ['exams', '/admin/exams.html', '#rows'],
    ['posts', '/admin/posts.html', '#rows'],
    ['schools', '/admin/schools.html', '#rows'],
    ['security', '/admin/security.html', '#password-form']
  ];
  for (const [name, path, selector] of adminPages) {
    await adminPage.goto(`${base}${path}`, { waitUntil: 'networkidle0' });
    await adminPage.waitForSelector(selector, { timeout: 10000 });
    await shot(adminPage, `admin-${name}`);
  }

  await browser.close();
  console.log('failures:', failures);
  console.log('consoleErrors:', consoleErrors);
  if (failures.length || consoleErrors.length) process.exit(1);
} catch (error) {
  console.error(error);
  await browser.close().catch(() => {});
  process.exit(1);
}
