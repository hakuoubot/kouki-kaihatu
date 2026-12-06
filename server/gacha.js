// ガチャ・きせかえ（skin_table / user_skin_table / pickup_table / pickup_item_table / gacha_log_table / wallet_table）
// きせかえの見た目と種類は public/js/chara.js の ITEMS が元。skin_table には起動時に足りない分を入れる（image_path = 'chara:<key>'）
const Chara = require('../public/js/chara.js');
const db = require('./db');

const TICKET_COST = 1;      // チケットで引く: 1枚
const GEM_COST = 150;       // ジェムで引く: 150
const DUP_GEMS = 20;        // ダブったらジェム20に変える
const WEIGHT = { 1: 40, 2: 30, 3: 20, 4: 10 }; // レア度ごとの出やすさ（1つあたり）
const PICK_HOURS = 3;       // ピックアップは3時間ごとに入れかわる
const PERIOD = PICK_HOURS * 3600 * 1000;
// ピックアップの順番（目玉は出やすさ3倍、当たりは2倍）
const ROTATION = [
  { title: 'キラキラステージ', main: 'idol', subs: ['ribbon', 'cat'] },
  { title: '図書館の夜', main: 'robe', subs: ['pajama', 'nightcap'] },
  { title: 'テスト前おうえん', main: 'hachimaki', subs: ['knit', 'glasses'] },
  { title: '会津の冬', main: 'happi', subs: ['flower', 'vest'] },
];
const RAR = { 1: 'N', 2: 'R', 3: 'SR', 4: 'SSR' };
const path = (key) => 'chara:' + key;
const keyOf = (p) => (p && p.startsWith('chara:') ? p.slice(6) : null);
const CAT_NAME = { komono: 'こもの', fuku: 'ふく' };
const CAT_KEY = { こもの: 'komono', ふく: 'fuku' };

// skin_table に ITEMS を入れる（もうあるものは名前・レア度だけ合わせる）
async function seedSkins(conn) {
  const q = conn || db;
  const [rows] = await q.query('SELECT skin_id, image_path FROM skin_table');
  const have = new Map(rows.map((r) => [r.image_path, r.skin_id]));
  for (const it of Chara.ITEMS) {
    if (have.has(path(it.key))) {
      await q.query('UPDATE skin_table SET skin_name = ?, category = ?, rarity = ?, is_study_limited = ? WHERE skin_id = ?',
        [it.name, CAT_NAME[it.cat], it.rarity, !!it.limited, have.get(path(it.key))]);
    } else {
      await q.query('INSERT INTO skin_table (skin_name, category, rarity, is_study_limited, image_path, is_active) VALUES (?, ?, ?, ?, ?, TRUE)',
        [it.name, CAT_NAME[it.cat], it.rarity, !!it.limited, path(it.key)]);
    }
  }
}

// 前からキャラ作成で こもの を付けていた人は、そのこものを持っていることにして、そのまま着ておく
async function migrateOldAccessories(conn) {
  const q = conn || db;
  const [rows] = await q.query("SELECT user_id, accessory FROM avatar_table WHERE accessory <> 'none' AND accessory <> ''");
  for (const r of rows) {
    const [[sk]] = await q.query('SELECT skin_id FROM skin_table WHERE image_path = ?', [path(r.accessory)]);
    if (sk) {
      const [[own]] = await q.query('SELECT user_skin_id FROM user_skin_table WHERE user_id = ? AND skin_id = ?', [r.user_id, sk.skin_id]);
      if (!own) {
        await q.query(`UPDATE user_skin_table us JOIN skin_table s ON s.skin_id = us.skin_id
          SET us.is_equipped = FALSE WHERE us.user_id = ? AND s.category = 'こもの'`, [r.user_id]);
        await q.query('INSERT INTO user_skin_table (user_id, skin_id, is_equipped, obtained_at) VALUES (?, ?, TRUE, NOW())', [r.user_id, sk.skin_id]);
      }
    }
    await q.query("UPDATE avatar_table SET accessory = 'none' WHERE user_id = ?", [r.user_id]);
  }
  if (rows.length) console.log(`前に付けていたこものを、きせかえに移しました（${rows.length}人）`);
}

// 着ているきせかえ（userId -> {acc, outfit}）
async function equippedMany(userIds) {
  const map = new Map();
  if (!userIds.length) return map;
  const [rows] = await db.query(`SELECT us.user_id, s.category, s.image_path FROM user_skin_table us
    JOIN skin_table s ON s.skin_id = us.skin_id WHERE us.is_equipped = TRUE AND us.user_id IN (?)`, [userIds]);
  for (const r of rows) {
    const e = map.get(r.user_id) || { acc: 'none', outfit: 'none' };
    if (r.category === 'こもの') e.acc = keyOf(r.image_path); else if (r.category === 'ふく') e.outfit = keyOf(r.image_path);
    map.set(r.user_id, e);
  }
  return map;
}

// ---------- ピックアップ ----------
const slotOf = (ms) => Math.floor(ms / PERIOD);
function bannerOf(slot) {
  const b = ROTATION[slot % ROTATION.length];
  return { pickupId: slot, title: b.title, main: b.main, subs: b.subs, startAt: new Date(slot * PERIOD), endAt: new Date((slot + 1) * PERIOD) };
}
// いまと次の2つを pickup_table に入れておく（pickup_id = 3時間の枠の番号なので、何度呼んでも同じ）
async function ensurePickups(now = Date.now()) {
  const s = slotOf(now), list = [0, 1, 2].map((k) => bannerOf(s + k));
  const [skins] = await db.query('SELECT skin_id, image_path FROM skin_table');
  const idOf = new Map(skins.map((r) => [keyOf(r.image_path), r.skin_id]));
  for (const b of list) {
    await db.query('INSERT IGNORE INTO pickup_table (pickup_id, title, start_at, end_at) VALUES (?, ?, ?, ?)', [b.pickupId, b.title, b.startAt, b.endAt]);
    const items = [[b.main, 1, 3.0], ...b.subs.map((k) => [k, 2, 2.0])];
    for (const [k, type, mul] of items) {
      if (idOf.has(k)) await db.query('INSERT IGNORE INTO pickup_item_table (pickup_id, skin_id, item_type, rate_multiplier) VALUES (?, ?, ?, ?)', [b.pickupId, idOf.get(k), type, mul]);
    }
  }
  return list;
}
async function multipliers(pickupId, conn) {
  const [rows] = await (conn || db).query('SELECT skin_id, rate_multiplier FROM pickup_item_table WHERE pickup_id = ?', [pickupId]);
  return new Map(rows.map((r) => [r.skin_id, Number(r.rate_multiplier)]));
}
// 引ける中身と、それぞれの出る確率
function pool(skins, mul, pay) {
  const list = skins.filter((s) => s.is_active && (pay === 'ticket' || !s.is_study_limited))
    .map((s) => ({ s, w: WEIGHT[s.rarity] * (mul.get(s.skin_id) || 1) }));
  const total = list.reduce((a, x) => a + x.w, 0);
  return list.map((x) => ({ ...x, p: x.w / total }));
}
const pct = (p) => Math.round(p * 1000) / 10; // 0.1% 単位

async function wallet(userId, conn) {
  const [[w]] = await (conn || db).query('SELECT ticket_count, gem_count FROM wallet_table WHERE user_id = ?', [userId]);
  return { tickets: w ? w.ticket_count : 0, gems: w ? w.gem_count : 0 };
}

// ガチャ画面に出すもの
async function overview(userId) {
  const banners = await ensurePickups();
  const cur = banners[0];
  const [skins] = await db.query('SELECT * FROM skin_table WHERE is_active = TRUE ORDER BY rarity DESC, skin_id');
  const [owned] = await db.query('SELECT skin_id FROM user_skin_table WHERE user_id = ?', [userId]);
  const own = new Set(owned.map((r) => r.skin_id));
  const mul = await multipliers(cur.pickupId);
  const pt = new Map(pool(skins, mul, 'ticket').map((x) => [x.s.skin_id, x.p]));
  const pg = new Map(pool(skins, mul, 'gem').map((x) => [x.s.skin_id, x.p]));
  const byKey = new Map(skins.map((s) => [keyOf(s.image_path), s]));
  const view = (k) => { const s = byKey.get(k); return s ? item(s, own) : null; };
  const bn = (b) => ({ pickupId: b.pickupId, title: b.title, startAt: b.startAt.getTime(), endAt: b.endAt.getTime(), main: view(b.main), subs: b.subs.map(view).filter(Boolean) });
  // 確率の合計: レア度ごと
  const byRar = (m) => { const o = {}; for (const s of skins) if (m.has(s.skin_id)) o[RAR[s.rarity]] = (o[RAR[s.rarity]] || 0) + m.get(s.skin_id); for (const k in o) o[k] = pct(o[k]); return o; };
  return {
    ...(await wallet(userId)), ticketCost: TICKET_COST, gemCost: GEM_COST, dupGems: DUP_GEMS, now: Date.now(),
    pickup: bn(cur), next: banners.slice(1).map(bn), rarityRates: { ticket: byRar(pt), gem: byRar(pg) },
    lineup: skins.map((s) => ({ ...item(s, own), rateTicket: pct(pt.get(s.skin_id) || 0), rateGem: pct(pg.get(s.skin_id) || 0) })),
  };
}
function item(s, own) {
  return { skinId: s.skin_id, key: keyOf(s.image_path), name: s.skin_name, cat: CAT_KEY[s.category] || s.category,
    rarity: RAR[s.rarity], limited: !!s.is_study_limited, owned: own ? own.has(s.skin_id) : undefined };
}

// 1回引く。pay = 'ticket' | 'gem'
async function pull(userId, pay) {
  if (pay !== 'ticket' && pay !== 'gem') throw Object.assign(new Error('引きかたがちがいます'), { status: 400 });
  const banners = await ensurePickups();
  const cur = banners[0];
  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();
    await conn.query('INSERT IGNORE INTO wallet_table (user_id, ticket_count, gem_count) VALUES (?, 0, 0)', [userId]);
    const [[w]] = await conn.query('SELECT ticket_count, gem_count FROM wallet_table WHERE user_id = ? FOR UPDATE', [userId]);
    if (pay === 'ticket' && w.ticket_count < TICKET_COST) throw Object.assign(new Error('チケットが足りません。30分勉強すると1枚もらえます'), { status: 400 });
    if (pay === 'gem' && w.gem_count < GEM_COST) throw Object.assign(new Error('ジェムが足りません'), { status: 400 });
    const [skins] = await conn.query('SELECT * FROM skin_table WHERE is_active = TRUE');
    const list = pool(skins, await multipliers(cur.pickupId, conn), pay);
    let r = Math.random(), got = list[list.length - 1].s;
    for (const x of list) { r -= x.p; if (r <= 0) { got = x.s; break; } }
    const [[own]] = await conn.query('SELECT user_skin_id FROM user_skin_table WHERE user_id = ? AND skin_id = ? FOR UPDATE', [userId, got.skin_id]);
    const dup = !!own;
    if (pay === 'ticket') await conn.query('UPDATE wallet_table SET ticket_count = ticket_count - ? WHERE user_id = ?', [TICKET_COST, userId]);
    else await conn.query('UPDATE wallet_table SET gem_count = gem_count - ? WHERE user_id = ?', [GEM_COST, userId]);
    if (dup) await conn.query('UPDATE wallet_table SET gem_count = gem_count + ? WHERE user_id = ?', [DUP_GEMS, userId]);
    else await conn.query('INSERT INTO user_skin_table (user_id, skin_id, is_equipped, obtained_at) VALUES (?, ?, FALSE, NOW())', [userId, got.skin_id]);
    await conn.query('INSERT INTO gacha_log_table (user_id, pickup_id, pay_type, skin_id, is_duplicate) VALUES (?, ?, ?, ?, ?)',
      [userId, cur.pickupId, pay, got.skin_id, dup]);
    await conn.commit();
    return { item: item(got), duplicate: dup, dupGems: dup ? DUP_GEMS : 0, ...(await wallet(userId)) };
  } catch (e) {
    await conn.rollback(); throw e;
  } finally {
    conn.release();
  }
}

// きせかえ一覧（持っているもの・持っていないもの）
async function closet(userId) {
  const [skins] = await db.query('SELECT * FROM skin_table WHERE is_active = TRUE ORDER BY rarity, skin_id');
  const [mine] = await db.query('SELECT skin_id, is_equipped FROM user_skin_table WHERE user_id = ?', [userId]);
  const own = new Set(mine.map((r) => r.skin_id)), on = new Set(mine.filter((r) => r.is_equipped).map((r) => r.skin_id));
  // 公開をやめたきせかえでも、持っていれば一覧に出す
  const [old] = await db.query(`SELECT s.* FROM skin_table s JOIN user_skin_table us ON us.skin_id = s.skin_id
    WHERE us.user_id = ? AND s.is_active = FALSE`, [userId]);
  return [...skins, ...old].map((s) => ({ ...item(s, own), equipped: on.has(s.skin_id) }));
}

// 着る（on=true）・はずす（on=false）。同じ種類（ふく / こもの）は1つだけ
async function equip(userId, skinId, on) {
  const [[s]] = await db.query(`SELECT s.category FROM user_skin_table us JOIN skin_table s ON s.skin_id = us.skin_id
    WHERE us.user_id = ? AND us.skin_id = ?`, [userId, skinId]);
  if (!s) throw Object.assign(new Error('まだ持っていないきせかえです'), { status: 400 });
  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();
    if (on) {
      await conn.query(`UPDATE user_skin_table us JOIN skin_table s ON s.skin_id = us.skin_id
        SET us.is_equipped = FALSE WHERE us.user_id = ? AND s.category = ?`, [userId, s.category]);
    }
    await conn.query('UPDATE user_skin_table SET is_equipped = ? WHERE user_id = ? AND skin_id = ?', [!!on, userId, skinId]);
    await conn.commit();
  } catch (e) { await conn.rollback(); throw e; } finally { conn.release(); }
}

module.exports = { seedSkins, migrateOldAccessories, equippedMany, overview, pull, closet, equip, ensurePickups, ROTATION, PICK_HOURS };
