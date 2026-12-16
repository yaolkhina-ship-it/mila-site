// node --test scripts/team-auth.test.mjs — вход во Внутреннюю систему (lib/team-auth.mjs)
import test from 'node:test';
import assert from 'node:assert/strict';
import { teamSign, teamVerify } from '../lib/team-auth.mjs';

test('ссылка: своя почта проходит, чужая и подделка нет', () => {
  const t = teamSign('link', 'yaolkhina@gmail.com', 1800, 's');
  assert.equal(teamVerify('link', t, 's'), 'yaolkhina@gmail.com');
  assert.equal(teamVerify('link', t, 'other'), null);
  assert.equal(teamVerify('dev', t, 's'), null, 'ссылка не годится как cookie');
  assert.equal(teamVerify('link', teamSign('link', 'someone@mail.ru', 1800, 's'), 's'), null);
  assert.equal(teamVerify('link', t.slice(0, -2) + 'xx', 's'), null);
  assert.equal(teamVerify('link', 'мусор', 's'), null);
});

test('срок: ссылка 30 минут, устройство год', () => {
  const now = Date.now();
  const t = teamSign('link', 'stylefromila@gmail.com', 1800, 's', now);
  assert.equal(teamVerify('link', t, 's', now + 1799e3), 'stylefromila@gmail.com');
  assert.equal(teamVerify('link', t, 's', now + 1801e3), null);
  const c = teamSign('dev', 'stylefromila@gmail.com', 365 * 86400, 's', now);
  assert.equal(teamVerify('dev', c, 's', now + 364 * 864e5), 'stylefromila@gmail.com');
});
