// 16.12.2026: вход во «Внутреннюю систему» (/team). Только почты Яны и Милы: ссылка из письма (30 минут),
// после неё устройство помнится год (cookie ms_team, HttpOnly). Данные (team/data.json) отдаёт только сервер.
import crypto from 'node:crypto';

export const TEAM = ['yaolkhina@gmail.com', 'stylefromila@gmail.com'];
export const LINK_MIN = 30, COOKIE_DAYS = 365;
const b64 = (s) => Buffer.from(s).toString('base64url');
const unb64 = (s) => { try { return Buffer.from(String(s), 'base64url').toString(); } catch { return ''; } };

export function teamSign(kind, email, ttlSec, secret, now = Date.now()) {
  const exp = Math.floor(now / 1000) + ttlSec;
  const body = kind + '|' + email + '|' + exp;
  return b64(body) + '.' + crypto.createHmac('sha256', secret).update('team:' + body).digest('base64url');
}

export function teamVerify(kind, tok, secret, now = Date.now()) {
  const [p, sig] = String(tok || '').split('.');
  if (!p || !sig) return null;
  const body = unb64(p), want = crypto.createHmac('sha256', secret).update('team:' + body).digest('base64url');
  if (sig.length !== want.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(want))) return null;
  const [k, email, exp] = body.split('|');
  if (k !== kind || !TEAM.includes(email) || Number(exp) * 1000 < now) return null;
  return email;
}

export function teamMail(link) {
  return {
    subject: 'Вход во Внутреннюю систему',
    html: `<p>Ссылка для входа во Внутреннюю систему:</p><p><a href="${link}" style="display:inline-block;padding:12px 22px;background:#111;color:#fff;text-decoration:none">Войти</a></p><p style="color:#777">Ссылка действует ${LINK_MIN} минут. После входа это устройство запомнится на год, вводить почту снова не нужно. Если вы не просили вход, просто удалите письмо.</p>`,
  };
}
