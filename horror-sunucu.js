// robloxgo - Korku oyunu sunucusu (game4)
// Oda sistemi: her oyuncu en fazla 4 oda açabilir. Odalar aynı sunucu içinde izole çalışır.
// Kurulum: npm install   Çalıştır: node horror-sunucu.js
const { WebSocketServer } = require("ws");
const crypto = require("crypto");

const PORT = Number(process.env.PORT || 8083);
const MAX_ODA_PER_OYUNCU = 4;
const MAX_ODA_OYUNCU = 6;
const TICK_MS = 100;
const MAX_MSG_BYTE = 2048;
const MAX_MSG_SEC = 40;
const KOD = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

const N = 11;            // labirent hücre kenarı
const G = N * 2 + 1;     // ızgara boyutu (duvar + hücre)
const T = 40;            // bir ızgara karesinin px boyutu
const ANAHTAR_HEDEF = 3;
const PIL_SAYI = 4;
const ANAHTAR_SAYISI = 3;
const CANAVAR_TABAN = 2;
const YURU = 4.5, KOSU = 7.5;
const CANAVAR_HIZ = 3.2, CANAVAR_YAVAS = 1.1;
const GORUS = 320;        // canavar bu mesafede oyuncuyu görür
const FENER_MENZIL = 190; // fener bu mesafedeki canavarı yavaşlatır
const OYUNCU_R = 10, CANAVAR_R = 14, YAKALA = 22;
const PIL_TUKETIM = 0.25;
const SONUC_BEKLE_MS = 6000;

const oyuncular = new Map(); // ws -> oyuncu
const odalar = new Map();    // kod -> oda

// ---------- Yardımcılar ----------
function gonder(ws, veri) {
  if (ws && ws.readyState === 1) ws.send(JSON.stringify(veri));
}
function odaya(oda, veri) {
  for (const p of oda.oyuncular.values()) gonder(p.ws, veri);
}
function temiz(s, max) {
  return String(s == null ? "" : s).replace(/[<>]/g, "").trim().slice(0, max);
}
function sayi(v, min, max) {
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : 0;
}
function kodUret() {
  let k;
  do {
    k = "";
    for (let i = 0; i < 6; i++) k += KOD[crypto.randomInt(KOD.length)];
  } while (odalar.has(k));
  return k;
}

// ---------- Labirent ----------
function labirentUret() {
  const g = Array.from({ length: G }, () => Array(G).fill(1));
  const ziyaret = Array.from({ length: N }, () => Array(N).fill(false));
  const yig = [[0, 0]];
  ziyaret[0][0] = true;
  g[1][1] = 0;
  while (yig.length) {
    const [cx, cy] = yig[yig.length - 1];
    const yonler = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([dx, dy]) => {
      const nx = cx + dx, ny = cy + dy;
      return nx >= 0 && ny >= 0 && nx < N && ny < N && !ziyaret[ny][nx];
    });
    if (!yonler.length) { yig.pop(); continue; }
    const [dx, dy] = yonler[crypto.randomInt(yonler.length)];
    const nx = cx + dx, ny = cy + dy;
    ziyaret[ny][nx] = true;
    g[cy * 2 + 1 + dy][cx * 2 + 1 + dx] = 0; // aradaki duvarı kaldır
    g[ny * 2 + 1][nx * 2 + 1] = 0;
    yig.push([nx, ny]);
  }
  return g;
}

function zeminListesi(g) {
  const liste = [];
  for (let y = 0; y < G; y++)
    for (let x = 0; x < G; x++)
      if (g[y][x] === 0) liste.push({ x: x * T + T / 2, y: y * T + T / 2, gx: x, gy: y });
  return liste;
}

function rastgeleCikar(liste, n) {
  const kopya = liste.slice();
  const secilen = [];
  while (secilen.length < n && kopya.length) {
    secilen.push(kopya.splice(crypto.randomInt(kopya.length), 1)[0]);
  }
  return secilen;
}

// ---------- Fizik ----------
function duvarMi(g, px, py) {
  const gx = Math.floor(px / T), gy = Math.floor(py / T);
  if (gx < 0 || gy < 0 || gx >= G || gy >= G) return true;
  return g[gy][gx] === 1;
}
function carpiyorMu(g, x, y, r) {
  return duvarMi(g, x - r, y - r) || duvarMi(g, x + r, y - r) ||
         duvarMi(g, x - r, y + r) || duvarMi(g, x + r, y + r);
}
// Eksen ayrık hareket: duvara çarpınca kayarak ilerler. Hareket olduysa true döner.
function hareket(g, v, dx, dy, r) {
  let hareketEtti = false;
  if (!carpiyorMu(g, v.x + dx, v.y, r)) { v.x += dx; hareketEtti = true; }
  if (!carpiyorMu(g, v.x, v.y + dy, r)) { v.y += dy; hareketEtti = true; }
  return hareketEtti;
}

// BFS ile hedefe giden bir sonraki hücreyi bulur. Yoksa null.
function sonrakiHucre(g, sx, sy, hx, hy) {
  if (sx === hx && sy === hy) return null;
  const key = (x, y) => y * G + x;
  const basla = key(sx, sy), hedef = key(hx, hy);
  const onceki = new Map([[basla, null]]);
  const kuyruk = [[sx, sy]];
  let i = 0, bulundu = false;
  while (i < kuyruk.length) {
    const [x, y] = kuyruk[i++];
    if (key(x, y) === hedef) { bulundu = true; break; }
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= G || ny >= G || g[ny][nx] === 1) continue;
      const k = key(nx, ny);
      if (onceki.has(k)) continue;
      onceki.set(k, key(x, y));
      kuyruk.push([nx, ny]);
    }
  }
  if (!bulundu) return null;
  let cur = hedef;
  while (onceki.get(cur) !== basla) cur = onceki.get(cur);
  return cur;
}

// ---------- Oda yönetimi ----------
function odaDurumuOzet(oda) {
  return {
    kod: oda.kod,
    ad: oda.ad,
    sahip: oda.sahipAd,
    oyuncu: oda.oyuncular.size,
    max: oda.max,
    sifreli: !!oda.sifre,
    durum: oda.durum
  };
}

function odalariYayinla() {
  const liste = [...odalar.values()].map(odaDurumuOzet);
  for (const [ws, p] of oyuncular) {
    gonder(ws, { t: "odalar", liste, benimOda: sahibinOdaSayisi(p.pid) });
  }
}

function sahibinOdaSayisi(pid) {
  let n = 0;
  for (const o of odalar.values()) if (o.sahipId === pid) n++;
  return n;
}

// Oyuncu odadan çıkar. Oda, sahibi çevrimiçi olduğu sürece açık kalır.
function odadanCikar(p) {
  const oda = p.oda && odalar.get(p.oda);
  p.oda = null;
  if (!oda) return;
  oda.oyuncular.delete(p.pid);
  if (oda.oyuncular.size > 0) odaya(oda, { t: "oyuncular", liste: oyuncuListesi(oda) });
  odalariYayinla();
}

// Sahip bağlantıyı koparırsa odası kapanır ve içindekiler lobiye döner.
function sahibinOdalariniKapat(pid) {
  for (const oda of [...odalar.values()]) {
    if (oda.sahipId !== pid) continue;
    clearTimeout(oda.zamanlayici);
    odaya(oda, { t: "hata", mesaj: "Oda sahibi çıktığı için oda kapandı." });
    for (const o of [...oda.oyuncular.values()]) {
      o.oda = null;
      gonder(o.ws, { t: "lobi" });
    }
    odalar.delete(oda.kod);
  }
}

function oyuncuListesi(oda) {
  return [...oda.oyuncular.values()].map(p => ({
    pid: p.pid, ad: p.ad, sahip: p.pid === oda.sahipId, cihaz: p.cihaz
  }));
}

function odaOlustur(p, msg) {
  if (sahibinOdaSayisi(p.pid) >= MAX_ODA_PER_OYUNCU) {
    return gonder(p.ws, { t: "hata", mesaj: "En fazla " + MAX_ODA_PER_OYUNCU + " oda açabilirsin." });
  }
  const kod = kodUret();
  const oda = {
    kod,
    ad: temiz(msg.ad, 24) || "Oda " + kod,
    sahipId: p.pid,
    sahipAd: p.ad,
    sifre: temiz(msg.sifre, 12) || null,
    max: Math.max(2, Math.min(MAX_ODA_OYUNCU, Math.floor(sayi(msg.max, 2, MAX_ODA_OYUNCU)) || 4)),
    durum: "bekle",
    oyuncular: new Map(),
    grid: null,
    anahtarlar: [],
    pil: [],
    anahtar: 0,
    cikis: null,
    canavarlar: [],
    sonuc: null,
    zamanlayici: null
  };
  odalar.set(kod, oda);
  odaKatil(p, oda);
  odalariYayinla();
}

function odaKatil(p, oda) {
  const eski = p.oda && odalar.get(p.oda);
  if (eski && eski.durum === "oyun") {
    return gonder(p.ws, { t: "hata", mesaj: "Oyun bitene kadar oda değiştiremezsin." });
  }
  if (p.oda) odadanCikar(p);
  oda.oyuncular.set(p.pid, p);
  p.oda = oda.kod;
  p.x = 60; p.y = 60; p.olu = false; p.pil = 100; p.sanity = 100; p.fener = false;
  p.girdi = { dx: 0, dy: 0, kos: false, fener: false };
  gonder(p.ws, {
    t: "odaya_girdin",
    kod: oda.kod, ad: oda.ad, sahipId: oda.sahipId, max: oda.max,
    durum: oda.durum, sonuc: oda.sonuc
  });
  odaya(oda, { t: "oyuncular", liste: oyuncuListesi(oda) });
}

function odaSifreKontrol(oda, sifre) {
  return !oda.sifre || oda.sifre === temiz(sifre, 12);
}

// ---------- Oyun ----------
function oyunBaslat(oda) {
  oda.grid = labirentUret();
  const zemin = zeminListesi(oda.grid);
  oda.cikis = { x: (G - 2) * T + T / 2, y: (G - 2) * T + T / 2 };
  const baslangicTop = zemin.filter(z => Math.hypot(z.x - 60, z.y - 60) > 300);
  oda.anahtarlar = rastgeleCikar(zemin, ANAHTAR_SAYISI).map(z => ({ x: z.x, y: z.y, alindi: false }));
  oda.pil = rastgeleCikar(zemin, PIL_SAYI).map(z => ({ x: z.x, y: z.y, alindi: false }));
  oda.anahtar = 0;
  oda.sonuc = null;
  const canavarSayi = CANAVAR_TABAN + Math.floor(oda.oyuncular.size / 2);
  oda.canavarlar = rastgeleCikar(baslangicTop, canavarSayi).map(z => ({
    x: z.x, y: z.y, vx: 0, vy: 0, tur: 0
  }));
  for (const p of oda.oyuncular.values()) {
    p.x = 60; p.y = 60; p.olu = false; p.pil = 100; p.sanity = 100; p.fener = false;
  }
  oda.durum = "oyun";
  odaya(oda, { t: "basladi", harita: oda.grid.map(r => r.join("")), anahtarHedef: ANAHTAR_HEDEF });
  odalariYayinla();
}

function oyunBitir(oda, sonuc) {
  oda.durum = "bitti";
  oda.sonuc = sonuc;
  odaya(oda, { t: "bitti", sonuc });
  odalariYayinla();
  oda.zamanlayici = setTimeout(() => {
    if (!odalar.has(oda.kod)) return;
    oda.durum = "bekle";
    oda.grid = null;
    oda.sonuc = null;
    odaya(oda, { t: "lobiye_dondu" });
    odalariYayinla();
  }, SONUC_BEKLE_MS);
}

function oyunTick(oda) {
  const g = oda.grid;
  const canlilar = [...oda.oyuncular.values()].filter(p => !p.olu);

  for (const p of canlilar) {
    let dx = p.girdi.dx, dy = p.girdi.dy;
    const m = Math.hypot(dx, dy);
    if (m > 1) { dx /= m; dy /= m; }
    const hiz = p.girdi.kos ? KOSU : YURU;
    hareket(g, p, dx * hiz, dy * hiz, OYUNCU_R);

    p.fener = !!p.girdi.fener && p.pil > 0;
    if (p.fener) p.pil = Math.max(0, p.pil - PIL_TUKETIM);

    for (const it of oda.pil) {
      if (!it.alindi && Math.hypot(it.x - p.x, it.y - p.y) < 26) { it.alindi = true; p.pil = Math.min(100, p.pil + 40); }
    }
    for (const it of oda.anahtarlar) {
      if (!it.alindi && Math.hypot(it.x - p.x, it.y - p.y) < 26) { it.alindi = true; oda.anahtar++; }
    }
  }

  // Canavarlar
  for (const c of oda.canavarlar) {
    let hedef = null, hd = Infinity;
    for (const p of canlilar) {
      const d = Math.hypot(p.x - c.x, p.y - c.y);
      if (d < hd) { hd = d; hedef = p; }
    }
    const fenerle = canlilar.some(p => p.fener && Math.hypot(p.x - c.x, p.y - c.y) < FENER_MENZIL);
    const hiz = fenerle ? CANAVAR_YAVAS : CANAVAR_HIZ;

    let hareketEtti = false;
    if (hedef && hd < GORUS) {
      const adim = sonrakiHucre(g,
        Math.floor(c.x / T), Math.floor(c.y / T),
        Math.floor(hedef.x / T), Math.floor(hedef.y / T));
      if (adim !== null) {
        const hx = (adim % G) * T + T / 2, hy = Math.floor(adim / G) * T + T / 2;
        const ddx = hx - c.x, ddy = hy - c.y, dd = Math.hypot(ddx, ddy) || 1;
        hareketEtti = hareket(g, c, ddx / dd * hiz, ddy / dd * hiz, CANAVAR_R);
      }
    }
    if (!hareketEtti) {
      if (c.tur-- <= 0 || !hareket(g, c, c.vx, c.vy, CANAVAR_R)) {
        const a = Math.random() * Math.PI * 2;
        c.vx = Math.cos(a) * 1.5; c.vy = Math.sin(a) * 1.5;
        c.tur = 15 + crypto.randomInt(20);
      }
    }
  }

  // Yakalanma, akıl sağlığı
  for (const p of canlilar) {
    let enYakin = Infinity;
    for (const c of oda.canavarlar) {
      const d = Math.hypot(p.x - c.x, p.y - c.y);
      if (d < enYakin) enYakin = d;
      if (d < YAKALA) {
        p.olu = true;
        p.fener = false;
        odaya(oda, { t: "olum", pid: p.pid, ad: p.ad });
      }
    }
    if (enYakin < 200) p.sanity = Math.max(0, p.sanity - (200 - enYakin) / 200 * 0.6);
    else p.sanity = Math.min(100, p.sanity + 0.1);
  }

  // Sonuç kontrolü
  const hayattaKalan = [...oda.oyuncular.values()].filter(p => !p.olu);
  if (oda.anahtar >= ANAHTAR_HEDEF &&
      hayattaKalan.some(p => Math.hypot(p.x - oda.cikis.x, p.y - oda.cikis.y) < 30)) {
    oyunBitir(oda, "kazandiniz");
    return;
  }
  if (oda.oyuncular.size > 0 && hayattaKalan.length === 0) {
    oyunBitir(oda, "kaybettiniz");
    return;
  }

  odaya(oda, {
    t: "durum",
    anahtar: oda.anahtar,
    anahtarHedef: ANAHTAR_HEDEF,
    cikis: oda.cikis,
    pil: oda.pil.filter(i => !i.alindi).map(i => ({ x: i.x, y: i.y })),
    anahtarlar: oda.anahtarlar.filter(i => !i.alindi).map(i => ({ x: i.x, y: i.y })),
    canavarlar: oda.canavarlar.map(c => ({ x: Math.round(c.x), y: Math.round(c.y) })),
    oyuncular: [...oda.oyuncular.values()].map(p => ({
      pid: p.pid, ad: p.ad, x: Math.round(p.x), y: Math.round(p.y),
      olu: p.olu, fener: p.fener, pil: Math.round(p.pil), sanity: Math.round(p.sanity)
    }))
  });
}

setInterval(() => {
  for (const oda of odalar.values()) if (oda.durum === "oyun") oyunTick(oda);
}, TICK_MS);

// ---------- Bağlantı ----------
const wss = new WebSocketServer({ port: PORT });
console.log("robloxgo Korku sunucusu çalışıyor: port " + PORT);

wss.on("connection", ws => {
  const p = { ws, pid: null, ad: "Misafir", cihaz: "pc", oda: null, girdi: { dx: 0, dy: 0, kos: false, fener: false },
    x: 60, y: 60, olu: false, pil: 100, sanity: 100, fener: false, mesajSayac: 0, sayacZaman: Date.now() };
  oyuncular.set(ws, p);
  gonder(ws, { t: "hos_geldin" });
  odalariYayinla();

  ws.on("message", raw => {
    if (raw.length > MAX_MSG_BYTE) return;
    const now = Date.now();
    if (now - p.sayacZaman > 1000) { p.sayacZaman = now; p.mesajSayac = 0; }
    if (++p.mesajSayac > MAX_MSG_SEC) return ws.close();

    let msg;
    try { msg = JSON.parse(raw); } catch (_) { return; }
    if (!msg || typeof msg.t !== "string") return;

    switch (msg.t) {
      case "giris": {
        p.pid = temiz(msg.pid, 64) || crypto.randomUUID();
        p.ad = temiz(msg.ad, 16) || "Misafir";
        p.cihaz = msg.cihaz === "phone" ? "phone" : "pc";
        gonder(ws, { t: "giris_tamam", pid: p.pid });
        odalariYayinla();
        break;
      }
      case "oda_olustur": if (p.pid) odaOlustur(p, msg); break;
      case "odaya_katil": {
        if (!p.pid) break;
        const oda = odalar.get(temiz(msg.kod, 6).toUpperCase());
        if (!oda) return gonder(ws, { t: "hata", mesaj: "Oda bulunamadı." });
        if (oda.durum !== "bekle") return gonder(ws, { t: "hata", mesaj: "Oyun devam ediyor." });
        if (oda.oyuncular.size >= oda.max) return gonder(ws, { t: "hata", mesaj: "Oda dolu." });
        if (!odaSifreKontrol(oda, msg.sifre)) return gonder(ws, { t: "hata", mesaj: "Şifre yanlış." });
        odaKatil(p, oda);
        odalariYayinla();
        break;
      }
      case "odadan_ayril": {
        const oda = p.oda && odalar.get(p.oda);
        if (oda && oda.durum === "oyun") {
          return gonder(ws, { t: "hata", mesaj: "Oyun bitene kadar odadan çıkamazsın." });
        }
        odadanCikar(p);
        gonder(ws, { t: "lobi" });
        break;
      }
      case "basla": {
        const oda = p.oda && odalar.get(p.oda);
        if (!oda || oda.sahipId !== p.pid) break;
        if (oda.durum !== "bekle") break;
        oyunBaslat(oda);
        break;
      }
      case "girdi": {
        p.girdi = {
          dx: sayi(msg.dx, -1, 1),
          dy: sayi(msg.dy, -1, 1),
          kos: !!msg.kos,
          fener: !!msg.fener
        };
        break;
      }
    }
  });

  ws.on("close", () => {
    if (p.pid) sahibinOdalariniKapat(p.pid);
    odadanCikar(p);
    oyuncular.delete(ws);
    odalariYayinla();
  });
});
