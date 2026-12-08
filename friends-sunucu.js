// robloxgo - arkadas servisi
// Port 8084. Kimlik dogrulamasi Firebase ID Token ile dogrula.js uzerinden yapilir.
const http = require("http");
const fs = require("fs");
const path = require("path");
const { jetonDogrula } = require("./dogrula");

const PORT = Number(process.env.PORT || 8084);
const DB_FILE = path.join(__dirname, "friends-data.json");
const MAX_BODY = 12 * 1024;
const ONLINE_MS = 55 * 1000;
const VALID_GAMES = new Set(["game1", "game2", "game3"]);
const RATE = new Map();

const TR = { ç: "c", ğ: "g", ı: "i", ö: "o", ş: "s", ü: "u", Ç: "c", Ğ: "g", İ: "i", I: "i", Ö: "o", Ş: "s", Ü: "u" };
function keyName(s) {
  return String(s || "").replace(/[çğıöşüÇĞİÖŞÜI]/g, c => TR[c]).toLowerCase();
}
function clean(s, max = 24) {
  return String(s || "").replace(/[<>\u0000-\u001f]/g, "").trim().slice(0, max);
}
function readDb() {
  try {
    const d = JSON.parse(fs.readFileSync(DB_FILE, "utf8"));
    if (!d || typeof d.profiles !== "object" || !d.profiles) return { profiles: {} };
    return d;
  } catch (e) {
    if (e.code === "ENOENT") return { profiles: {} };
    throw e;
  }
}
let db = readDb();
function saveDb() {
  const tmp = DB_FILE + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2));
  fs.renameSync(tmp, DB_FILE);
}
function newProfile(user) {
  const p = {
    uid: user.uid,
    name: clean(user.ad, 14) || "Oyuncu",
    friends: [],
    incoming: [],
    outgoing: [],
    notifications: [],
    presence: { gameId: null, roomCode: null, lastSeen: 0 }
  };
  db.profiles[user.uid] = p;
  saveDb();
  return p;
}
function profileFor(user) {
  let p = db.profiles[user.uid];
  if (!p) p = newProfile(user);
  const nextName = clean(user.ad, 14) || "Oyuncu";
  if (p.name !== nextName) { p.name = nextName; saveDb(); }
  return p;
}
function online(p) {
  return !!(p && p.presence && Date.now() - Number(p.presence.lastSeen || 0) < ONLINE_MS);
}
function dto(p) {
  const isOnline = online(p);
  return {
    uid: p.uid,
    name: p.name,
    online: isOnline,
    presence: isOnline ? {
      gameId: p.presence.gameId || null,
      roomCode: p.presence.roomCode || null
    } : null
  };
}
function notify(p, data) {
  p.notifications.unshift({
    id: require("crypto").randomBytes(9).toString("hex"),
    type: data.type,
    title: clean(data.title, 60),
    text: clean(data.text, 140),
    fromUid: data.fromUid || null,
    fromName: clean(data.fromName, 14),
    createdAt: Date.now(),
    read: false
  });
  p.notifications = p.notifications.slice(0, 60);
}
function uniquePush(arr, value) {
  if (!arr.includes(value)) arr.push(value);
}
function uniqueRemove(arr, value) {
  const i = arr.indexOf(value);
  if (i !== -1) arr.splice(i, 1);
}
function json(res, status, value) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Authorization, Content-Type"
  });
  res.end(JSON.stringify(value));
}
function readBody(req) {
  return new Promise((resolve, reject) => {
    let body = "";
    req.on("data", chunk => {
      body += chunk;
      if (body.length > MAX_BODY) {
        reject(new Error("İstek çok büyük."));
        req.destroy();
      }
    });
    req.on("end", () => {
      try { resolve(JSON.parse(body || "{}")); }
      catch (_) { reject(new Error("Geçersiz JSON.")); }
    });
    req.on("error", reject);
  });
}
async function authenticate(req) {
  const h = String(req.headers.authorization || "");
  const m = h.match(/^Bearer\s+(.+)$/i);
  if (!m) return null;
  try { return await jetonDogrula(m[1]); }
  catch (e) { console.error("Arkadaş servisi token kontrolü:", e.message); return null; }
}
function rateAllowed(uid) {
  const now = Date.now();
  const old = RATE.get(uid);
  if (!old || now - old.start > 60000) {
    RATE.set(uid, { start: now, count: 1 });
    return true;
  }
  old.count++;
  return old.count <= 90;
}
function snapshot(p) {
  const friends = p.friends.map(uid => db.profiles[uid]).filter(Boolean).map(dto);
  const requests = p.incoming.map(uid => db.profiles[uid]).filter(Boolean).map(dto);
  const notifications = p.notifications.slice(0, 30);
  return {
    ok: true,
    me: { name: p.name },
    friends,
    requests,
    notifications,
    unread: p.notifications.filter(n => !n.read).length
  };
}

const server = http.createServer(async (req, res) => {
  try {
    if (req.method === "OPTIONS") return json(res, 204, {});
    const url = new URL(req.url, "http://localhost");
    if (req.method === "GET" && (url.pathname === "/" || url.pathname === "/health")) {
      return json(res, 200, { ok: true, service: "robloxgo-friends", version: 1 });
    }
    if (!url.pathname.startsWith("/api/")) return json(res, 404, { ok: false, error: "Bulunamadı." });
    if (!(["GET", "POST"].includes(req.method))) return json(res, 405, { ok: false, error: "Yöntem desteklenmiyor." });

    const user = await authenticate(req);
    if (!user) return json(res, 401, { ok: false, error: "Oturum doğrulanamadı. Yeniden giriş yap." });
    if (!rateAllowed(user.uid)) return json(res, 429, { ok: false, error: "Çok fazla istek. Biraz bekle." });
    const me = profileFor(user);

    if (req.method === "GET" && url.pathname === "/api/snapshot") {
      return json(res, 200, snapshot(me));
    }

    if (req.method === "GET" && url.pathname === "/api/search") {
      const q = clean(url.searchParams.get("q"), 24);
      if (q.length < 2) return json(res, 200, { ok: true, results: [] });
      const k = keyName(q);
      const results = Object.values(db.profiles)
        .filter(p => p.uid !== me.uid && keyName(p.name).includes(k))
        .slice(0, 15)
        .map(p => {
          let relation = "none";
          if (me.friends.includes(p.uid)) relation = "friend";
          else if (me.outgoing.includes(p.uid)) relation = "pending";
          else if (me.incoming.includes(p.uid)) relation = "incoming";
          return Object.assign(dto(p), { relation });
        });
      return json(res, 200, { ok: true, results });
    }

    const body = req.method === "POST" ? await readBody(req) : {};

    if (req.method === "POST" && url.pathname === "/api/presence") {
      const gameId = VALID_GAMES.has(body.gameId) ? body.gameId : null;
      const roomCode = gameId && /^[A-Z0-9]{5}$/.test(String(body.roomCode || "").toUpperCase())
        ? String(body.roomCode).toUpperCase() : null;
      me.presence = { gameId, roomCode, lastSeen: Date.now() };
      saveDb();
      return json(res, 200, { ok: true });
    }

    if (req.method === "POST" && url.pathname === "/api/request") {
      const targetUid = clean(body.targetUid, 160);
      const target = db.profiles[targetUid];
      if (!target || target.uid === me.uid) return json(res, 404, { ok: false, error: "Oyuncu bulunamadı." });
      if (me.friends.includes(target.uid)) return json(res, 409, { ok: false, error: "Zaten arkadaşsınız." });
      if (me.incoming.includes(target.uid)) {
        // İki taraf birbirine aynı anda istek gönderdiyse doğrudan arkadaş yap.
        uniquePush(me.friends, target.uid); uniquePush(target.friends, me.uid);
        uniqueRemove(me.incoming, target.uid); uniqueRemove(target.outgoing, me.uid);
        notify(target, { type: "accepted", title: "Arkadaş oldunuz", text: me.name + " ile artık arkadaşsınız.", fromUid: me.uid, fromName: me.name });
        notify(me, { type: "accepted", title: "Arkadaş oldunuz", text: target.name + " ile artık arkadaşsınız.", fromUid: target.uid, fromName: target.name });
        saveDb();
        return json(res, 200, { ok: true, relation: "friend", message: "Arkadaş oldunuz." });
      }
      if (me.outgoing.includes(target.uid)) return json(res, 200, { ok: true, relation: "pending", message: "İstek zaten gönderilmiş." });
      uniquePush(me.outgoing, target.uid);
      uniquePush(target.incoming, me.uid);
      notify(target, { type: "request", title: "Arkadaşlık isteği", text: me.name + " sana arkadaşlık isteği gönderdi.", fromUid: me.uid, fromName: me.name });
      saveDb();
      return json(res, 200, { ok: true, relation: "pending", message: "Arkadaşlık isteği gönderildi." });
    }

    if (req.method === "POST" && url.pathname === "/api/respond") {
      const fromUid = clean(body.fromUid, 160);
      const action = body.action === "accept" ? "accept" : body.action === "reject" ? "reject" : "";
      const sender = db.profiles[fromUid];
      if (!sender || !action || !me.incoming.includes(fromUid)) return json(res, 400, { ok: false, error: "İstek bulunamadı." });
      uniqueRemove(me.incoming, fromUid);
      uniqueRemove(sender.outgoing, me.uid);
      if (action === "accept") {
        uniquePush(me.friends, fromUid); uniquePush(sender.friends, me.uid);
        notify(sender, { type: "accepted", title: "İstek kabul edildi", text: me.name + " arkadaşlık isteğini kabul etti.", fromUid: me.uid, fromName: me.name });
      } else {
        notify(sender, { type: "rejected", title: "İstek yanıtlandı", text: me.name + " arkadaşlık isteğini kabul etmedi.", fromUid: me.uid, fromName: me.name });
      }
      saveDb();
      return json(res, 200, { ok: true });
    }

    if (req.method === "POST" && url.pathname === "/api/remove") {
      const targetUid = clean(body.targetUid, 160);
      const target = db.profiles[targetUid];
      if (!target || !me.friends.includes(targetUid)) return json(res, 404, { ok: false, error: "Arkadaş bulunamadı." });
      uniqueRemove(me.friends, targetUid);
      uniqueRemove(target.friends, me.uid);
      saveDb();
      return json(res, 200, { ok: true });
    }

    if (req.method === "POST" && url.pathname === "/api/notifications/read") {
      me.notifications.forEach(n => { n.read = true; });
      saveDb();
      return json(res, 200, { ok: true });
    }

    return json(res, 404, { ok: false, error: "İşlem bulunamadı." });
  } catch (e) {
    console.error("Arkadaş servisi hatası:", e.stack || e.message);
    if (!res.headersSent) json(res, 500, { ok: false, error: "Sunucu hatası." });
  }
});

server.listen(PORT, () => console.log("robloxgo arkadaş servisi çalışıyor: port " + PORT));
