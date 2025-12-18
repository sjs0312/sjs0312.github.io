import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { OtpStore, generateNumericCode } from './otpStore.js';
import { createAliyunSmsClient, sendAliyunSms } from './aliyunSms.js';

function requiredEnv(name) {
  const v = process.env[name];
  if (!v) throw new Error(`缺少环境变量 ${name}`);
  return v;
}

function isChinaMainlandPhone(phone) {
  return /^1\d{10}$/.test(String(phone || '').trim());
}

function jsonError(res, status, message) {
  return res.status(status).json({ ok: false, message });
}

export function createApp() {
  const PORT = Number(process.env.PORT || 3000);
  const CORS_ORIGIN = (process.env.CORS_ORIGIN || '').trim();

  const OTP_TTL_SECONDS = Number(process.env.OTP_TTL_SECONDS || 300);
  const OTP_COOLDOWN_SECONDS = Number(process.env.OTP_COOLDOWN_SECONDS || 60);

  const SMS_PROVIDER = (process.env.SMS_PROVIDER || 'aliyun').trim();

  const otpStore = new OtpStore({
    ttlMs: OTP_TTL_SECONDS * 1000,
    cooldownMs: OTP_COOLDOWN_SECONDS * 1000,
    maxPerHour: 5
  });

  let aliyunClient = null;
  if (SMS_PROVIDER === 'aliyun') {
    const accessKeyId = requiredEnv('ALIYUN_ACCESS_KEY_ID');
    const accessKeySecret = requiredEnv('ALIYUN_ACCESS_KEY_SECRET');
    const region = (process.env.ALIYUN_SMS_REGION || 'cn-hangzhou').trim();
    const endpoint = (process.env.ALIYUN_SMS_ENDPOINT || 'dysmsapi.aliyuncs.com').trim();

    aliyunClient = createAliyunSmsClient({ accessKeyId, accessKeySecret, region, endpoint });
  }

  const app = express();
  app.disable('x-powered-by');

  app.use(helmet());
  app.use(express.json({ limit: '32kb' }));

  if (CORS_ORIGIN) {
    app.use(cors({ origin: CORS_ORIGIN, credentials: true }));
  } else {
    app.use(cors());
  }

  // 基本限流（按 IP）
  app.use(
    rateLimit({
      windowMs: 60 * 1000,
      limit: 120,
      standardHeaders: true,
      legacyHeaders: false
    })
  );

  // 方便本地一键跑起来：同一个端口同时托管静态站点
  const __filename = fileURLToPath(import.meta.url);
  const __dirname = path.dirname(__filename);
  const siteRoot = path.resolve(__dirname, '..', '..');
  app.use(express.static(siteRoot));

  app.get('/api/health', (req, res) => {
    res.json({ ok: true });
  });

  app.post('/api/auth/send-sms', async (req, res) => {
    const phone = String(req.body?.phone || '').trim();
    const purpose = String(req.body?.purpose || 'login').trim();

    if (purpose !== 'login') {
      return jsonError(res, 400, '不支持的验证码用途');
    }

    if (!isChinaMainlandPhone(phone)) {
      return jsonError(res, 400, '手机号格式不正确');
    }

    const can = otpStore.canSend(phone);
    if (!can.ok) {
      if (can.reason === 'cooldown') {
        return jsonError(res, 429, `发送过于频繁，请 ${Math.ceil(can.waitMs / 1000)} 秒后再试`);
      }
      return jsonError(res, 429, '发送次数过多，请稍后再试');
    }

    const code = generateNumericCode(6);
    otpStore.saveCode(phone, code);

    try {
      if (SMS_PROVIDER === 'mock') {
        // 本地调试：不下发短信，只打印验证码
        // 注意：生产环境不要使用 mock
        // eslint-disable-next-line no-console
        console.log(`[mock-sms] phone=${phone} code=${code}`);
        return res.json({ ok: true });
      }

      const signName = requiredEnv('ALIYUN_SMS_SIGN_NAME');
      const templateCode = requiredEnv('ALIYUN_SMS_TEMPLATE_CODE');
      const paramKey = (process.env.ALIYUN_SMS_TEMPLATE_PARAM_KEY || 'code').trim();

      await sendAliyunSms({
        client: aliyunClient,
        phone,
        signName,
        templateCode,
        templateParam: { [paramKey]: code }
      });

      return res.json({ ok: true });
    } catch (err) {
      // eslint-disable-next-line no-console
      console.error('send-sms failed:', err);
      return jsonError(res, 500, '验证码发送失败');
    }
  });

  app.post('/api/auth/login-sms', (req, res) => {
    const phone = String(req.body?.phone || '').trim();
    const code = String(req.body?.code || '').trim();

    if (!isChinaMainlandPhone(phone)) {
      return jsonError(res, 400, '手机号格式不正确');
    }

    if (!/^\d{4,8}$/.test(code)) {
      return jsonError(res, 400, '验证码格式不正确');
    }

    const v = otpStore.verify(phone, code);
    if (!v.ok) {
      if (v.reason === 'expired') return jsonError(res, 400, '验证码已过期');
      if (v.reason === 'mismatch') return jsonError(res, 400, '验证码错误');
      return jsonError(res, 400, '验证码无效');
    }

    const token = crypto.randomBytes(24).toString('hex');
    return res.json({ ok: true, token });
  });

  app.post('/api/auth/login-password', (req, res) => {
    const username = String(req.body?.username || '').trim();
    const password = String(req.body?.password || '').trim();

    const adminUser = String(process.env.ADMIN_USERNAME || 'admin');
    const adminPass = String(process.env.ADMIN_PASSWORD || 'admin123');

    if (!username || !password) {
      return jsonError(res, 400, '请输入账号和密码');
    }

    if (username !== adminUser || password !== adminPass) {
      return jsonError(res, 401, '账号或密码错误');
    }

    const token = crypto.randomBytes(24).toString('hex');
    return res.json({ ok: true, token });
  });

  return { app, PORT };
}
