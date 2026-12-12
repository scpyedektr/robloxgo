// robloxgo - RP oyunu sunucusu
// Ev, araba, iş, polis, suç, tutuklama, hapis, kıyafet, sohbet, parkur
const { WebSocketServer } = require("ws");

const PORT = process.env.PORT || 8081;
const MAX_OYUNCU = 20;
const DUNYA = 2400;
const R = 16;
const TICK_MS = 100;
const KOPUK_MS = 10000;
const HAPIS_MS = 20000;
const KOD = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

// Binalar (sabit)
const BINA = {
  karakol: { x: 1000, y: 1000, w: 200, h: 140, ad: "Karakol" },
  bayi:    { x: 1500, y: 1000, w: 200, h: 140, ad: "Araba Bayisi" },
  emlak:   { x: 1000, y: 1500, w: 200, h: 140, ad: "Emlakçı" },
  is:      { x: 1500, y: 1500, w: 200, h: 140, ad: "İş Merkezi" },
  kiyafet: { x: 500,  y: 1000, w: 180, h: 140, ad: "Kıyafetçi" },
  suc:     { x: 500,  y: 1500, w: 180, h: 140, ad: "Sokak" },
  parkur:  { x: 2100, y: 600,  w: 140, h: 120, ad: "Parkur" }
};
const HAPIS_NOKTA = { x: 1100, y: 1080 };
const CIKIS_NOKTA = { x: 1100, y: 1220 };
const DOGUS = [[700, 950], [1700, 950], [700, 1450], [1700, 1450], [2100, 300], [300, 2100]];
const RENKLER = ["#e53935", "#1e88e5", "#43a047", "#fdd835", "#8e24aa", "#fb8c00", "#ffffff", "#263238"];
const AP_LIMIT = { ten: 4, sac: 3, sacRenk: 4, ust: 7, alt: 7, sapka: 2 };

// Parkur ayarları
const PARKUR_ODUL = 5000;
const PARKUR_SURE_MS = 60000;
const PARKUR_HEDEF_SAYISI = 6;
const PARKUR_YARICAP = 34;
const PARKUR_ALAN = { x: 1950, y: 800, w: 450, h: 350 };

const odalar = new Map();
let sayac = 1;

// ---------- Yardımcılar ----------
const gonder = (ws, v) => { if (ws && ws.readyState === 1) ws.send(JSON.stringify(v)); };
const yay = (oda, v, haric = null) => {
  for (const p of oda.oyuncular.values()) if (p.ws && p.ws !== haric) gonder(p.ws, v);
};
const bildir = (p, mesaj) => gonder(p.ws, { type: "bildir", mesaj });
const mesafe = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const sinirla = (v, a, b) => Math.max(a, Math.min(b, v));
const temiz = (s, n) => String(s || "").replace(/[<>]/g, "").trim().slice(0, n);
const tamsayi = (v, max) => sinirla(Math.floor(Number(v) || 0), 0, max);
const token = () => Math.random().toString(36).slice(2) + Date.now().toString(36);
const rastgele = n => Math.floor(Math.random() * n);

function kutuMesafe(p, b) {
  const cx = sinirla(p.x, b.x, b.x + b.w);
  const cy = sinirla(p.y, b.y, b.y + b.h);
  return Math.hypot(p.x - cx, p.y - cy);
}

function yeniKod() {
  let k;
  do {
    k = "";
    for (let i = 0; i < 5; i++) k += KOD[rastgele(KOD.length)];
  } while (odalar.has(k));
  return k;
}

function evleriKur() {
  const liste = [];
  for (let i = 0; i < 8; i++) {
    liste.push({
      id: "ev" + i, x: 200 + (i % 4) * 500, y: 200 + Math.floor(i / 4) * 300,
      w: 130, h: 110, fiyat: 3000, sahip: null
    });
  }
  return liste;
}

function araclariKur() {
  const liste = [];
  for (let i = 0; i < 6; i++) {
    liste.push({
      id: "c" + i, ad: "Araba " + (i + 1), x: 1450 + (i % 3) * 40, y: 1200 + Math.floor(i / 3) * 40,
      aci: 0, renk: RENKLER[i], fiyat: 1500 + i * 500, sahip: null, surucu: null
    });
  }
  return liste;
}

function rastgeleGorunum() {
  return {
    ten: rastgele(5), sac: rastgele(4), sacRenk: rastgele(5),
    ust: rastgele(8), alt: rastgele(8), sapka: 0
  };
}

function oyuncuOlustur(ws, isim) {
  const d = DOGUS[rastgele(DOGUS.length)];
  return {
    id: ws.id, token: token(), name: temiz(isim, 14) || "Oyuncu",
    x: d[0], y: d[1], aci: 0, ap: rastgeleGorunum(),
    rol: "vatandas", para: 500, aranan: 0, sonAranan: 0,
    arac: null, hapis: 0, sonIs: 0, sonSuc: 0,
    parkur: null,
    ws, timer: null
  };
}

function odaKur(ad) {
  return {
    kod: yeniKod(), ad: temiz(ad, 20) || "Şehir", oyuncular: new Map(),
    evler: evleriKur(), araclar: araclariKur()
  };
}

function katilmaMesaji(oda, p) {
  return {
    type: "joined", code: oda.kod, id: p.id, token: p.token,
    self: { x: p.x, y: p.y }
  };
}

function adi(oda, id) {
  const p = id ? oda.oyuncular.get(id) : null;
  return p ? p.name : null;
}

function cikar(oda, p) {
  if (!p.arac) return;
  const c = oda.araclar.find(x => x.id === p.arac);
  if (c) c.surucu = null;
  p.arac = null;
}

function odayaKatil(ws, oda, isim) {
  const p = oyuncuOlustur(ws, isim);
  ws.oda = oda;
  oda.oyuncular.set(p.id, p);
  gonder(ws, katilmaMesaji(oda, p));
  yay(oda, { type: "ayrildi", ad: null, katildi: p.name }, ws);
}

function kaldir(oda, p) {
  if (p.ws) return;
  cikar(oda, p);
  p.parkur = null;
  oda.evler.forEach(e => { if (e.sahip === p.id) e.sahip = null; });
  oda.araclar.forEach(c => { if (c.sahip === p.id) c.sahip = null; });
  oda.oyuncular.delete(p.id);
  if (oda.oyuncular.size === 0) {
    odalar.delete(oda.kod);
    return;
  }
  yay(oda, { type: "ayrildi", ad: p.name });
}

function ayril(ws) {
  const oda = ws.oda;
  if (!oda) return;
  ws.oda = null;
  const p = oda.oyuncular.get(ws.id);
  if (!p || p.ws !== ws) return;
  p.ws = null;
  p.timer = setTimeout(() => kaldir(oda, p), KOPUK_MS);
}

// ---------- Parkur ----------
function parkurBaslat(oda, p) {
  if (p.parkur) return bildir(p, "Zaten parkurdasın");
  if (p.hapis) return;
  if (p.arac) return bildir(p, "Araçtan inmelisin");

  const hedefler = [];
  for (let i = 0; i < PARKUR_HEDEF_SAYISI; i++) {
    hedefler.push({
      x: PARKUR_ALAN.x + 30 + rastgele(PARKUR_ALAN.w - 60),
      y: PARKUR_ALAN.y + 30 + rastgele(PARKUR_ALAN.h - 60)
    });
  }
  p.parkur = {
    hedefler,
    index: 0,
    baslangic: Date.now()
  };
  p.x = PARKUR.x + PARKUR.w / 2;
  p.y = PARKUR.y + PARKUR.h + 30;
  bildir(p, "Parkur başladı! " + PARKUR_HEDEF_SAYISI + " hedefe ulaş, +$" + PARKUR_ODUL);
}

function parkurIptal(p, sebep) {
  if (!p.parkur) return;
  p.parkur = null;
  if (sebep) bildir(p, sebep);
}

function parkurKontrol(oda, p) {
  if (!p.parkur) return;
  const simdi = Date.now();
  if (simdi - p.parkur.baslangic > PARKUR_SURE_MS) {
    return parkurIptal(p, "Parkur süresi doldu!");
  }
  const h = p.parkur.hedefler[p.parkur.index];
  if (!h) return;
  if (Math.hypot(p.x - h.x, p.y - h.y) <= PARKUR_YARICAP) {
    p.parkur.index++;
    if (p.parkur.index >= p.parkur.hedefler.length) {
      p.para += PARKUR_ODUL;
      p.parkur = null;
      bildir(p, "Parkuru tamamladın! +$" + PARKUR_ODUL);
    } else {
      bildir(p, "Hedef " + p.parkur.index + "/" + p.parkur.hedefler.length + " tamam!");
    }
  }
}

// ---------- Etkileşimler ----------
function etkilesim(oda, p, tur, id) {
  if (p.hapis) return;

  if (tur === "ev") {
    const ev = oda.evler.find(e => e.id === id);
    if (!ev || kutuMesafe(p, ev) > 60) return;
    if (!ev.sahip) {
      if (oda.evler.some(e => e.sahip === p.id)) return bildir(p, "Zaten bir evin var");
      if (p.para < ev.fiyat) return bildir(p, "Yetersiz para");
      p.para -= ev.fiyat;
      ev.sahip = p.id;
      bildir(p, "Evi satın aldın!");
    } else if (ev.sahip === p.id) {
      p.para += Math.round(ev.fiyat * 0.5);
      ev.sahip = null;
      bildir(p, "Evi sattın (yarı fiyat)");
    } else {
      bildir(p, "Bu ev başkasına ait");
    }
    return;
  }

  if (tur === "arac") {
    const c = oda.araclar.find(x => x.id === id);
    if (!c || mesafe(p, c) > 60) return;
    if (p.arac === c.id) {
      cikar(oda, p);
      p.x = c.x;
      p.y = c.y + 30;
      return;
    }
    if (p.arac) return;
    parkurIptal(p, "Araçtayken parkur olmaz.");
    if (c.sahip === p.id) {
      if (c.surucu) return bildir(p, "Araç başka biri tarafından kullanılıyor");
      c.surucu = p.id;
      p.arac = c.id;
      p.x = c.x;
      p.y = c.y;
      return;
    }
    if (c.sahip) return bildir(p, "Bu araç başkasına ait");
    if (oda.araclar.some(x => x.sahip === p.id)) return bildir(p, "Zaten bir araban var");
    if (p.para < c.fiyat) return bildir(p, "Yetersiz para");
    p.para -= c.fiyat;
    c.sahip = p.id;
    bildir(p, c.ad + " satın aldın!");
    return;
  }

  if (tur === "bina") {
    const b = BINA[id];
    if (!b) return;
    if (id === "parkur") {
      if (kutuMesafe(p, b) > 150) return;
      parkurBaslat(oda, p);
      return;
    }
    if (kutuMesafe(p, b) > 60) return;
    const simdi = Date.now();

    if (id === "karakol") {
      p.rol = p.rol === "polis" ? "vatandas" : "polis";
      if (p.rol === "polis") p.aranan = 0;
      bildir(p, p.rol === "polis" ? "Polis oldun! Suçluları tutukla." : "Görevden ayrıldın.");
    } else if (id === "is") {
      if (simdi - p.sonIs < 4000) return;
      p.sonIs = simdi;
      p.para += 25;
    } else if (id === "suc") {
      if (p.rol === "polis") return bildir(p, "Polisler suç işleyemez");
      if (simdi - p.sonSuc < 15000) return bildir(p, "Biraz bekle");
      p.sonSuc = simdi;
      p.sonAranan = simdi;
      p.para += 200;
      p.aranan = Math.min(3, p.aranan + 1);
      for (const q of oda.oyuncular.values()) {
        if (q.rol === "polis" && q.ws) {
          gonder(q.ws, { type: "olay", kind: "suc", ad: p.name, x: Math.round(p.x), y: Math.round(p.y) });
        }
      }
      bildir(p, "Suç işledin! Polisler seni arıyor.");
    } else {
      bildir(p, "Araç ve evleri yakınlarındaki nesnelerden satın alabilirsin.");
    }
    return;
  }

  if (tur === "tutukla") {
    const h = oda.oyuncular.get(id);
    if (!h || h === p || p.rol !== "polis" || h.aranan <= 0 || h.hapis > 0 || mesafe(p, h) > 80) return;
    cikar(oda, h);
    parkurIptal(h, "Tutuklandın, parkur iptal.");
    h.hapis = Date.now() + HAPIS_MS;
    h.aranan = 0;
    h.x = HAPIS_NOKTA.x;
    h.y = HAPIS_NOKTA.y;
    p.para += 150;
    bildir(p, h.name + " tutuklandı (+$150)");
    bildir(h, "Tutuklandın! 20 saniye hapiste kalacaksın.");
  }
}

// ---------- Anlık durum ----------
function anlik(oda) {
  yay(oda, {
    type: "snap",
    oyuncular: [...oda.oyuncular.values()].map(p => ({
      id: p.id, name: p.name,
      x: Math.round(p.x), y: Math.round(p.y), aci: Number(p.aci.toFixed(2)),
      ap: p.ap, rol: p.rol, aranan: p.aranan, para: p.para,
      hapis: p.hapis > 0, arac: p.arac,
      parkur: p.parkur ? {
        index: p.parkur.index,
        toplam: p.parkur.hedefler.length,
        hedef: p.parkur.hedefler[p.parkur.index] || null,
        kalan: Math.max(0, PARKUR_SURE_MS - (Date.now() - p.parkur.baslangic))
      } : null
    })),
    araclar: oda.araclar.map(c => ({
      id: c.id, ad: c.ad, x: Math.round(c.x), y: Math.round(c.y),
      aci: Number(c.aci.toFixed(2)), renk: c.renk, fiyat: c.fiyat,
      sahipId: c.sahip, sahip: adi(oda, c.sahip), surucu: c.surucu
    })),
    evler: oda.evler.map(e => ({
      id: e.id, x: e.x, y: e.y, w: e.w, h: e.h, fiyat: e.fiyat,
      sahipId: e.sahip, sahip: adi(oda, e.sahip)
    }))
  });
}

// ---------- Ana döngü ----------
setInterval(() => {
  const simdi = Date.now();
  for (const oda of odalar.values()) {
    for (const p of oda.oyuncular.values()) {
      if (p.hapis > 0 && simdi >= p.hapis) {
        p.hapis = 0;
        p.x = CIKIS_NOKTA.x;
        p.y = CIKIS_NOKTA.y;
        bildir(p, "Hapisten çıktın.");
      }
      if (p.aranan > 0 && simdi - p.sonAranan > 60000) {
        p.aranan--;
        p.sonAranan = simdi;
      }
    }
    anlik(oda);
  }
}, TICK_MS);

// ---------- Bağlantılar ----------
const wss = new WebSocketServer({ port: PORT });

wss.on("connection", ws => {
  ws.id = "p" + sayac++;
  ws.oda = null;

  ws.on("message", raw => {
    let m;
    try { m = JSON.parse(raw.toString()); } catch (_) { return; }
    if (!m || typeof m.type !== "string") return;

    const oda = ws.oda;
    const p = oda ? oda.oyuncular.get(ws.id) : null;

    switch (m.type) {
      case "create": {
        if (oda) return;
        const yeni = odaKur(m.oda);
        odalar.set(yeni.kod, yeni);
        odayaKatil(ws, yeni, m.name);
        break;
      }

      case "liste": {
        gonder(ws, { type: "liste", odalar: [...odalar.values()].filter(o => o.oyuncular.size > 0).map(o => ({ kod: o.kod, ad: o.ad, oyuncu: o.oyuncular.size, max: MAX_OYUNCU, durum: "acik" })) });
        break;
      }
      case "join": {
        if (oda) return;
        const hedef = odalar.get(temiz(m.code, 5).toUpperCase());
        if (!hedef) return gonder(ws, { type: "error", message: "Oda bulunamadı." });
        if (hedef.oyuncular.size >= MAX_OYUNCU) return gonder(ws, { type: "error", message: "Oda dolu." });
        odayaKatil(ws, hedef, m.name);
        break;
      }

      case "rejoin": {
        if (oda) return;
        const hedef = odalar.get(temiz(m.code, 5).toUpperCase());
        const eski = hedef ? [...hedef.oyuncular.values()].find(q => q.token === m.token) : null;
        if (!eski) return gonder(ws, { type: "error", message: "Oturum bulunamadı." });
        if (eski.timer) { clearTimeout(eski.timer); eski.timer = null; }
        if (eski.ws && eski.ws !== ws) {
          const onceki = eski.ws;
          onceki.oda = null;
          onceki.close();
        }
        eski.ws = ws;
        ws.id = eski.id;
        ws.oda = hedef;
        gonder(ws, katilmaMesaji(hedef, eski));
        break;
      }

      case "move": {
        if (!p || p.hapis > 0) break;
        p.x = sinirla(Number(m.x) || 0, R, DUNYA - R);
        p.y = sinirla(Number(m.y) || 0, R, DUNYA - R);
        p.aci = Number(m.aci) || 0;
        parkurKontrol(oda, p);
        if (p.arac) {
          const c = oda.araclar.find(x => x.id === p.arac);
          if (c && c.surucu === p.id) {
            c.x = p.x;
            c.y = p.y;
            c.aci = p.aci;
          }
        }
        break;
      }

      case "etkilesim": {
        if (p) etkilesim(oda, p, String(m.tur || ""), String(m.id || ""));
        break;
      }

      case "tutukla": {
        if (p) etkilesim(oda, p, "tutukla", String(m.id || ""));
        break;
      }

      case "gorunum": {
        if (!p) break;
        const a = m.ap || {};
        p.ap = {
          ten: tamsayi(a.ten, AP_LIMIT.ten),
          sac: tamsayi(a.sac, AP_LIMIT.sac),
          sacRenk: tamsayi(a.sacRenk, AP_LIMIT.sacRenk),
          ust: tamsayi(a.ust, AP_LIMIT.ust),
          alt: tamsayi(a.alt, AP_LIMIT.alt),
          sapka: tamsayi(a.sapka, AP_LIMIT.sapka)
        };
        break;
      }

      case "chat": {
        if (!oda) return;
        const metin = temiz(m.text, 200);
        if (metin && p) yay(oda, { type: "chat", from: p.name, text: metin });
        break;
      }

      case "leave": {
        if (!oda) return;
        ws.oda = null;
        if (p) {
          p.ws = null;
          if (p.timer) clearTimeout(p.timer);
          kaldir(oda, p);
        }
        break;
      }
    }
  });

  ws.on("close", () => ayril(ws));
});

setInterval(() => {
  wss.clients.forEach(c => { if (c.readyState === 1) c.ping(); });
}, 25000);

console.log(`robloxgo RP sunucusu çalışıyor: port ${PORT}`);
