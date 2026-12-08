// robloxgo - hesap ortak kodu (hesap-sunucu.js, dogrula.js ve hesap-yonet.js kullanır)
// Hesaplar bu bilgisayarda hesaplar.json dosyasında durur. Şifreler düz yazı değil, scrypt ile karıştırılmış (hash) saklanır.
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const DOSYA = path.join(__dirname, "hesaplar.json");
const ANAHTAR_DOSYA = path.join(__dirname, "gizli.key");
const JETON_OMRU_SN = 30 * 24 * 3600; // 30 gün

const AD_RE = /^[A-Za-z0-9_çğıöşüÇĞİÖŞÜ]{3,14}$/;
const TR = { ç: "c", ğ: "g", ı: "i", ö: "o", ş: "s", ü: "u", Ç: "c", Ğ: "g", İ: "i", I: "i", Ö: "o", Ş: "s", Ü: "u" };

function adGecerli(ad) { return typeof ad === "string" && AD_RE.test(ad); }
// "Ali", "ALİ", "alı" aynı kişi sayılır
function adAnahtar(ad) { return "h_" + ad.replace(/[çğıöşüÇĞİÖŞÜI]/g, c => TR[c]).toLowerCase(); }
function sifreGecerli(s) { return typeof s === "string" && s.length >= 6 && s.length <= 64; }

// ---------- Dosya ----------
function oku() {
  let metin;
  try { metin = fs.readFileSync(DOSYA, "utf8"); }
  catch (e) { if (e.code === "ENOENT") return { hesaplar: {} }; throw e; }
  const d = JSON.parse(metin); // bozuksa hata verir; boş sanıp üzerine yazmayız
  if (!d || typeof d.hesaplar !== "object") return { hesaplar: {} };
  return d;
}
function yaz(d) {
  const gecici = DOSYA + ".tmp";
  fs.writeFileSync(gecici, JSON.stringify(d, null, 1));
  fs.renameSync(gecici, DOSYA);
}

// ---------- Şifre ----------
function sifreHashle(sifre, tuz) {
  return new Promise((ok, hata) => crypto.scrypt(sifre, tuz, 64, (e, k) => (e ? hata(e) : ok(k.toString("hex")))));
}
function sifreHashleSenkron(sifre, tuz) { return crypto.scryptSync(sifre, tuz, 64).toString("hex"); }
function hashEsit(a, b) {
  const x = Buffer.from(a, "hex"), y = Buffer.from(b, "hex");
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

// ---------- Jeton (oturum anahtarı) ----------
let anahtarBellek = null;
function anahtar() {
  if (anahtarBellek) return anahtarBellek;
  try { anahtarBellek = fs.readFileSync(ANAHTAR_DOSYA, "utf8").trim(); } catch (_) {}
  if (!anahtarBellek) {
    try { fs.writeFileSync(ANAHTAR_DOSYA, crypto.randomBytes(32).toString("hex"), { flag: "wx" }); } catch (_) {}
    anahtarBellek = fs.readFileSync(ANAHTAR_DOSYA, "utf8").trim();
  }
  return anahtarBellek;
}
function imza(veri) { return crypto.createHmac("sha256", anahtar()).update(veri).digest("base64url"); }

function jetonUret(id, surum) {
  const p = Buffer.from(JSON.stringify({ u: id, s: surum, e: Math.floor(Date.now() / 1000) + JETON_OMRU_SN })).toString("base64url");
  return p + "." + imza(p);
}
// Geçerliyse { u: hesapId, n: görünenAd } döner, değilse null
function jetonCoz(jeton) {
  try {
    const [p, s] = String(jeton || "").split(".");
    if (!p || !s) return null;
    const beklenen = Buffer.from(imza(p)), gelen = Buffer.from(s);
    if (beklenen.length !== gelen.length || !crypto.timingSafeEqual(beklenen, gelen)) return null;
    const v = JSON.parse(Buffer.from(p, "base64url").toString("utf8"));
    if (!(v.e > Date.now() / 1000)) return null;
    const h = oku().hesaplar[v.u];
    if (!h || h.surum !== v.s) return null; // hesap silinmiş veya şifresi sıfırlanmış
    return { u: v.u, n: h.ad };
  } catch (_) { return null; }
}

module.exports = { adGecerli, adAnahtar, sifreGecerli, oku, yaz, sifreHashle, sifreHashleSenkron, hashEsit, jetonUret, jetonCoz };
