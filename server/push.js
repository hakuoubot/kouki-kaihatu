// プッシュ通知（Web Push）。アプリを閉じていても、スマホやパソコンに通知を出す。
// ・鍵（VAPID）は .env の VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY。書いていなければ、
//   はじめて使うときに作って app_setting_table に保存する（Render を作りなおしても同じ鍵を使える）
// ・iPhone は「ホーム画面に追加」したアプリからだけ受けとれる（iOS 16.4 から）
// ・送れなくなった端末（410/404）は、登録を消す
const webpush = require('web-push');
const db = require('./db');

let ready = null;
function keys() {
  if (!ready) {
    ready = (async () => {
      let pub = process.env.VAPID_PUBLIC_KEY, priv = process.env.VAPID_PRIVATE_KEY;
      if (!pub || !priv) {
        const [rows] = await db.query("SELECT setting_key AS k, setting_value AS v FROM app_setting_table WHERE setting_key IN ('vapid_public_key', 'vapid_private_key')");
        const m = Object.fromEntries(rows.map((r) => [r.k, r.v]));
        pub = m.vapid_public_key; priv = m.vapid_private_key;
        if (!pub || !priv) {
          const k = webpush.generateVAPIDKeys();
          await db.query("INSERT IGNORE INTO app_setting_table (setting_key, setting_value) VALUES ('vapid_public_key', ?), ('vapid_private_key', ?)", [k.publicKey, k.privateKey]);
          // 2台のサーバーが同時に作ったときは、先に保存された方を使う
          const [again] = await db.query("SELECT setting_key AS k, setting_value AS v FROM app_setting_table WHERE setting_key IN ('vapid_public_key', 'vapid_private_key')");
          const a = Object.fromEntries(again.map((r) => [r.k, r.v]));
          pub = a.vapid_public_key; priv = a.vapid_private_key;
        }
      }
      const contact = process.env.APP_URL && /^https:/.test(process.env.APP_URL) ? process.env.APP_URL : 'mailto:noreply@studynest.invalid';
      webpush.setVapidDetails(contact, pub, priv);
      return { publicKey: pub };
    })().catch((e) => { ready = null; throw e; });
  }
  return ready;
}

async function publicKey() { return (await keys()).publicKey; }

// この端末を登録する（同じ送り先なら、持ち主を入れかえる＝ログインしなおした人のものにする）
async function subscribe(userId, sub, device) {
  const endpoint = String(sub?.endpoint || '');
  const p256dh = String(sub?.keys?.p256dh || ''), auth = String(sub?.keys?.auth || '');
  if (!/^https:\/\//.test(endpoint) || endpoint.length > 500 || !p256dh || p256dh.length > 255 || !auth || auth.length > 64) return false;
  await db.query(
    `INSERT INTO push_subscription_table (user_id, endpoint, p256dh, auth, device) VALUES (?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE user_id = VALUES(user_id), p256dh = VALUES(p256dh), auth = VALUES(auth), device = VALUES(device)`,
    [userId, endpoint, p256dh, auth, device ? String(device).slice(0, 100) : null]);
  return true;
}
async function unsubscribe(userId, endpoint) {
  await db.query('DELETE FROM push_subscription_table WHERE user_id = ? AND endpoint = ?', [userId, String(endpoint || '')]);
}
async function count(userId) {
  const [[r]] = await db.query('SELECT COUNT(*) AS n FROM push_subscription_table WHERE user_id = ?', [userId]);
  return Number(r.n);
}

// userId の全部の端末に送る。送れた数を返す。payload: {title, body, tag, url}
// テストでは module.exports.sender を入れかえる
async function sendTo(userId, payload) {
  await keys();
  const [subs] = await db.query('SELECT subscription_id, endpoint, p256dh, auth FROM push_subscription_table WHERE user_id = ?', [userId]);
  let ok = 0;
  for (const s of subs) {
    try {
      await module.exports.sender({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(payload), { TTL: 600, urgency: 'high' });
      ok++;
    } catch (e) {
      if (e.statusCode === 404 || e.statusCode === 410) await db.query('DELETE FROM push_subscription_table WHERE subscription_id = ?', [s.subscription_id]);
      else console.error('プッシュ通知を送れませんでした', e.statusCode || '', e.message);
    }
  }
  return ok;
}

module.exports = { publicKey, subscribe, unsubscribe, count, sendTo, sender: (sub, body, opts) => webpush.sendNotification(sub, body, opts) };
