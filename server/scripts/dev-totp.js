import { authenticator } from 'otplib';
import QRCode from 'qrcode';

// 仅用于本地开发/演示：用已知的 TOTP 密钥生成当前动态码。
// 生产环境禁止使用，管理员应通过身份验证器 App 获取动态码。
if (process.env.NODE_ENV === 'production') {
  console.error('dev-totp 仅用于本地开发，生产环境禁止使用。');
  process.exit(1);
}

const args = process.argv.slice(2);
const qrRequested = args.includes('--qr');
const secretArg = args.find((arg) => !arg.startsWith('--'));
const secret = String(secretArg || process.env.DEV_TOTP_SECRET || '')
  .replace(/[\s-]/g, '')
  .toUpperCase();

if (!secret) {
  console.error('用法: npm run dev:totp -- <BASE32_TOTP_SECRET>');
  process.exit(1);
}

try {
  const code = authenticator.generate(secret);
  console.log(`TOTP: ${code}`);
  console.log(`有效期剩余: ${authenticator.timeRemaining()} 秒`);

  if (qrRequested) {
    const qrPath = '/tmp/campus2-admin-totp.png';
    await QRCode.toFile(qrPath, authenticator.keyuri('admin', '校内网 2.0', secret), {
      width: 320,
      margin: 2
    });
    console.log(`二维码: ${qrPath}`);
  }
} catch (error) {
  console.error(`无法生成动态码: ${error.message}`);
  process.exit(1);
}
