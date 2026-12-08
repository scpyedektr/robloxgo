// Sunucuya sadece robloxgo hesabıyla (kullanıcı adı + şifre) giriş yapanları alır (Firebase kimlik jetonu doğrulama)
const crypto = require("crypto");

const PROJE = "robloxgo-e32ee";
const SERTIFIKA_URL = "https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com";
let sertifikalar = null, sonAlma = 0;

async function sertifikaAl(kid) {
  const eski = Date.now() - sonAlma;
  if (!sertifikalar || eski > 3600000 || (!sertifikalar[kid] && eski > 60000)) {
    const r = await fetch(SERTIFIKA_URL);
    if (!r.ok) throw new Error("Sertifika alınamadı");
    sertifikalar = await r.json();
    sonAlma = Date.now();
  }
  return sertifikalar[kid];
}

// Geçerliyse { uid, ad } döner, değilse null. Sadece şifreli (password) girişler geçer.
async function jetonDogrula(jeton) {
  const [h, p, imza] = String(jeton || "").split(".");
  if (!imza) return null;
  const oku = s => JSON.parse(Buffer.from(s, "base64url").toString("utf8"));
  const bas = oku(h), veri = oku(p);
  const simdi = Math.floor(Date.now() / 1000);
  if (bas.alg !== "RS256" || veri.aud !== PROJE ||
      veri.iss !== "https://securetoken.google.com/" + PROJE ||
      !veri.sub || !(veri.exp > simdi) || !(veri.iat <= simdi + 300)) return null;
  if (!veri.firebase || veri.firebase.sign_in_provider !== "password") return null;
  const sertifika = await sertifikaAl(bas.kid);
  if (!sertifika) return null;
  const tamam = crypto.verify("RSA-SHA256", Buffer.from(h + "." + p), sertifika, Buffer.from(imza, "base64url"));
  if (!tamam) return null;
  const ad = String(veri.name || String(veri.email || "").split("@")[0] || "Oyuncu").replace(/[<>]/g, "").slice(0, 14);
  return { uid: veri.sub, ad };
}

// create / join / rejoin mesajları geçerli hesap olmadan oyuna ulaşmaz.
// Oyuncu adı da hesabın adıyla değiştirilir (kimse başkasının adıyla giremez).
function dogrulamaEkle(ws) {
  const asil = ws.emit.bind(ws);
  let sira = Promise.resolve();
  ws.emit = (olay, ...args) => {
    if (olay !== "message" && olay !== "close") return asil(olay, ...args);
    sira = sira.then(async () => {
      if (olay === "message") {
        let m = null;
        try { m = JSON.parse(args[0].toString()); } catch (_) {}
        if (m && ["create", "join", "rejoin"].includes(m.type)) {
          let v = null;
          try { v = await jetonDogrula(m.kimlik); } catch (_) {}
          if (!v) {
            ws.send(JSON.stringify({ type: "error", message: "Oynamak için robloxgo hesabınla giriş yap." }));
            return;
          }
          ws.uid = v.uid;
          ws.hesapAdi = v.ad;
          m.name = v.ad;
          delete m.kimlik;
          args[0] = Buffer.from(JSON.stringify(m));
        }
      }
      asil(olay, ...args);
    }).catch(e => console.error("Mesaj hatası:", e));
    return true;
  };
}

module.exports = { dogrulamaEkle, jetonDogrula };
