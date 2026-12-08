// robloxgo - hesap sunucusu (kullanıcı adı + şifre). Mail, Google, Firebase yok.
// Port 8083. yayin.js bunu da otomatik başlatır ve adresini adres-hesap.txt'ye yazar.
const http = require("http");
const crypto = require("crypto");
const o = require("./hesap-ortak");

const PORT = process.env.PORT || 8083;
const SAYAC = new Map(); // deneme sınırı: anahtar -> { n, bitis }

function sinirIci(k, max) {
  const s = SAYAC.get(k);
  if (!s) return true;
  if (Date.now() > s.bitis) { SAYAC.delete(k); return true; }
  return s.n < max;
}
function sinirArttir(k, sureMs) {
  const s = SAYAC.get(k);
  if (s && Date.now() <= s.bitis) s.n++;
  else SAYAC.set(k, { n: 1, bitis: Date.now() + sureMs });
}
setInterval(() => { const t = Date.now(); for (const [k, s] of SAYAC) if (t > s.bitis) SAYAC.delete(k); }, 600000);

function yanit(res, kod, obj) {
  res.writeHead(kod, {
    "Content-Type": "application/json; charset=utf-8",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type"
  });
  res.end(JSON.stringify(obj));
}
function govdeOku(req) {
  return new Promise((ok, hata) => {
    let b = "";
    req.on("data", c => { b += c; if (b.length > 2048) { hata(new Error("büyük")); req.destroy(); } });
    req.on("end", () => { try { ok(JSON.parse(b || "{}")); } catch (e) { hata(e); } });
    req.on("error", hata);
  });
}
function ipAl(req) { return String(req.headers["cf-connecting-ip"] || req.socket.remoteAddress || "?"); }

async function kayit(req, res, g) {
  const ip = ipAl(req);
  if (!o.adGecerli(g.ad)) return yanit(res, 400, { hata: "Kullanıcı adı 3-14 karakter olmalı (harf, rakam, _)." });
  if (!o.sifreGecerli(g.sifre)) return yanit(res, 400, { hata: "Şifre 6-64 karakter olmalı." });
  if (!sinirIci("kayit:" + ip, 5)) return yanit(res, 429, { hata: "Çok fazla hesap açtın. Bir saat sonra tekrar dene." });

  const tuz = crypto.randomBytes(16).toString("hex");
  const hash = await o.sifreHashle(g.sifre, tuz);
  const d = o.oku(); // hash beklerken değişmiş olabilir, bu yüzden şimdi oku
  const id = o.adAnahtar(g.ad);
  if (d.hesaplar[id]) return yanit(res, 409, { hata: "Bu kullanıcı adı alınmış." });
  d.hesaplar[id] = { ad: g.ad, tuz, hash, surum: 1, olusturma: new Date().toISOString() };
  o.yaz(d);
  sinirArttir("kayit:" + ip, 3600000);
  yanit(res, 200, { ok: true, ad: g.ad, jeton: o.jetonUret(id, 1) });
}

async function giris(req, res, g) {
  const ip = ipAl(req);
  const id = o.adGecerli(g.ad) ? o.adAnahtar(g.ad) : "";
  if (!sinirIci("ip:" + ip, 15) || !sinirIci("ad:" + id, 8))
    return yanit(res, 429, { hata: "Çok fazla yanlış deneme. 10 dakika bekle." });
  const h = id ? o.oku().hesaplar[id] : null;
  const hash = await o.sifreHashle(String(g.sifre || "").slice(0, 64), h ? h.tuz : "0000000000000000");
  if (!h || !o.hashEsit(hash, h.hash)) {
    sinirArttir("ip:" + ip, 600000);
    if (id) sinirArttir("ad:" + id, 600000);
    return yanit(res, 401, { hata: "Kullanıcı adı veya şifre yanlış." });
  }
  SAYAC.delete("ad:" + id);
  yanit(res, 200, { ok: true, ad: h.ad, jeton: o.jetonUret(id, h.surum) });
}

function kontrol(res, g) {
  const v = o.jetonCoz(g.jeton);
  if (!v) return yanit(res, 401, { ok: false });
  yanit(res, 200, { ok: true, ad: v.n });
}

http.createServer(async (req, res) => {
  try {
    if (req.method === "OPTIONS") return yanit(res, 204, {});
    if (req.method === "GET") return yanit(res, 200, { ok: true, servis: "robloxgo-hesap" });
    if (req.method !== "POST") return yanit(res, 405, { hata: "Yöntem yok." });
    const g = await govdeOku(req);
    if (req.url === "/kayit") return await kayit(req, res, g);
    if (req.url === "/giris") return await giris(req, res, g);
    if (req.url === "/kontrol") return kontrol(res, g);
    yanit(res, 404, { hata: "Bulunamadı." });
  } catch (e) {
    console.error("İstek hatası:", e.message);
    yanit(res, 500, { hata: "Sunucu hatası." });
  }
}).listen(PORT, () => console.log("robloxgo hesap sunucusu çalışıyor: port " + PORT));
