// robloxgo - Game 1 sunucusu (zombi dalgalarÄ±, silahlar, sandÄ±k, puan)
// Kurulum: npm install   Ã‡alÄ±ÅŸtÄ±r: node server.js
const { WebSocketServer } = require("ws");
const { dogrulamaEkle } = require("./dogrula");

const PORT = process.env.PORT || 8080;
const MAX_OYUNCU = 8;
const WORLD = 1600;
const OYUNCU_R = 18;
const ZOMBI_R = 16;
const KOPUK_SURE_MS = 30000;
const TICK_MS = 50;
const KOD = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

const SANDIK = { x: 1000, y: 1300, fiyat: 500 };
const SANDIK_SILAHLARI = ["shotgun", "rifle", "smg"];
const SILAHLAR = {
  pistol:  { hasar: 25, hiz: 400, sarjor: 12, menzil: 520, pellet: 1, yayilma: 0 },
  shotgun: { hasar: 14, hiz: 800, sarjor: 6,  menzil: 300, pellet: 5, yayilma: 0.22 },
  rifle:   { hasar: 35, hiz: 160, sarjor: 30, menzil: 850, pellet: 1, yayilma: 0 },
  smg:     { hasar: 15, hiz: 90,  sarjor: 40, menzil: 450, pellet: 1, yayilma: 0.07 }
};

const ENGELLER = [
  { x: 600, y: 600, w: 400, h: 60 }, { x: 600, y: 940, w: 400, h: 60 },
  { x: 600, y: 600, w: 60, h: 400 }, { x: 940, y: 600, w: 60, h: 400 },
  { x: 300, y: 300, w: 120, h: 120 }, { x: 1180, y: 1180, w: 120, h: 120 },
  { x: 1180, y: 300, w: 120, h: 120 }, { x: 300, y: 1180, w: 120, h: 120 }
];

const SPAWNLAR = [
  [120, 120], [1480, 120], [120, 1480], [1480, 1480],
  [800, 120], [800, 1480], [120, 800], [1480, 800]
];

const odalar = new Map();
let sayac = 1;

// ---------- YardÄ±mcÄ±lar ----------
function gonder(ws, veri) {
  if (ws && ws.readyState === 1) ws.send(JSON.stringify(veri));
}
function odayaYay(oda, veri, haric = null) {
  for (const p of oda.oyuncular.values()) {
    if (p.ws && p.ws !== haric) gonder(p.ws, veri);
  }
}
function olay(oda, obj) {
  odayaYay(oda, Object.assign({ type: "olay" }, obj));
}
function yeniKod() {
  let kod;
  do {
    kod = "";
    for (let i = 0; i < 5; i++) kod += KOD[Math.floor(Math.random() * KOD.length)];
  } while (odalar.has(kod));
  return kod;
}
function metinTemizle(s, max) {
  return String(s || "").replace(/[<>]/g, "").trim().slice(0, max);
}
function sayi(v) {
  return Math.max(0, Math.min(WORLD, Number(v) || 0));
}
function yeniToken() {
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}
function engelCoz(v, r) {
  for (const o of ENGELLER) {
    const cx = Math.max(o.x, Math.min(v.x, o.x + o.w));
    const cy = Math.max(o.y, Math.min(v.y, o.y + o.h));
    const dx = v.x - cx, dy = v.y - cy;
    const d = Math.hypot(dx, dy);
    if (d > 0 && d < r) {
      const it = (r - d) / d;
      v.x += dx * it;
      v.y += dy * it;
    }
  }
  v.x = Math.max(r, Math.min(WORLD - r, v.x));
  v.y = Math.max(r, Math.min(WORLD - r, v.y));
}

// ---------- Oyuncu ----------
function sifirla(p) {
  p.hp = 100;
  p.skor = 0;
  p.puan = 0;
  p.canli = true;
  p.silah = "pistol";
  p.mermi = SILAHLAR.pistol.sarjor;
}
function spawnAta(p, oda) {
  const s = SPAWNLAR[oda.spawnSayaci++ % SPAWNLAR.length];
  p.x = s[0];
  p.y = s[1];
}
function yeniOyuncu(ws, isim) {
  const p = {
    id: ws.id, token: yeniToken(), name: metinTemizle(isim, 16) || "Oyuncu",
    x: 800, y: 800, ws, timer: null, sonAtes: 0
  };
  sifirla(p);
  return p;
}
function katilmaMesaji(oda, p) {
  return {
    type: "joined",
    code: oda.kod,
    id: p.id,
    token: p.token,
    host: oda.kurucu,
    started: oda.basladi,
    durum: oda.durum,
    self: { x: p.x, y: p.y },
    sandik: SANDIK,
    players: [...oda.oyuncular.values()].map(q => ({ id: q.id, name: q.name, x: q.x, y: q.y }))
  };
}
function odayaKatil(ws, oda, isim) {
  const p = yeniOyuncu(ws, isim);
  if (oda.basladi) spawnAta(p, oda);
  ws.oda = oda;
  ws.isim = p.name;
  oda.oyuncular.set(p.id, p);
  gonder(ws, katilmaMesaji(oda, p));
  odayaYay(oda, { type: "playerJoined", player: { id: p.id, name: p.name, x: p.x, y: p.y } }, ws);
}
function kaldirOyuncu(oda, p) {
  if (p.ws) return;
  oda.oyuncular.delete(p.id);
  if (oda.oyuncular.size === 0) {
    odalar.delete(oda.kod);
    return;
  }
  if (oda.kurucu === p.id) oda.kurucu = oda.oyuncular.keys().next().value;
  odayaYay(oda, { type: "playerLeft", id: p.id, host: oda.kurucu });
}
function ayril(ws) {
  const oda = ws.oda;
  if (!oda) return;
  ws.oda = null;
  const p = oda.oyuncular.get(ws.id);
  if (!p || p.ws !== ws) return;
  p.ws = null;
  p.timer = setTimeout(() => kaldirOyuncu(oda, p), KOPUK_SURE_MS);
}

// ---------- Oyun akÄ±ÅŸÄ± ----------
function zombiEkle(oda) {
  const canlilar = [...oda.oyuncular.values()].filter(p => p.canli);
  let x, y;
  if (canlilar.length > 0) {
    const hedef = canlilar[Math.floor(Math.random() * canlilar.length)];
    const aci = Math.random() * Math.PI * 2;
    const mesafe = 380 + Math.random() * 160;
    x = Math.max(30, Math.min(WORLD - 30, hedef.x + Math.cos(aci) * mesafe));
    y = Math.max(30, Math.min(WORLD - 30, hedef.y + Math.sin(aci) * mesafe));
  } else {
    x = WORLD / 2;
    y = 30;
  }
  const konum = { x, y };
  engelCoz(konum, ZOMBI_R);
  const can = 60 + oda.dalga * 15;
  oda.zombiler.push({ id: "z" + (oda.zid++), x: konum.x, y: konum.y, hp: can, max: can, bekle: 0 });
}
function yeniDalga(oda) {
  oda.dalga++;
  oda.durum = "dalga";
  oda.spawnKalan = 4 + oda.dalga * 3;
  oda.spawnZamani = 0;
  for (const p of oda.oyuncular.values()) {
    if (!p.canli) {
      p.canli = true;
      p.hp = 100;
      spawnAta(p, oda);
    }
  }
  olay(oda, { kind: "dalga", dalga: oda.dalga });
}
function oyunBaslat(oda) {
  oda.basladi = true;
  oda.dalga = 0;
  oda.zombiler = [];
  oda.spawnSayaci = 0;
  for (const p of oda.oyuncular.values()) {
    sifirla(p);
    spawnAta(p, oda);
  }
  yeniDalga(oda);
}
function bitir(oda) {
  oda.basladi = false;
  oda.durum = "bitti";
  oda.zombiler = [];
  const liste = [...oda.oyuncular.values()]
    .sort((a, b) => b.skor - a.skor)
    .map(p => ({ ad: p.name, skor: p.skor }));
  olay(oda, { kind: "bitti", dalga: oda.dalga, liste });
}
function odaTick(oda, dt) {
  if (oda.durum === "dalga") {
    oda.spawnZamani -= dt;
    if (oda.spawnKalan > 0 && oda.spawnZamani <= 0) {
      zombiEkle(oda);
      oda.spawnKalan--;
      oda.spawnZamani = Math.max(0.35, 1.2 - oda.dalga * 0.05);
    }
    if (oda.spawnKalan === 0 && oda.zombiler.length === 0) {
      oda.durum = "mola";
      oda.molaSure = 6;
      olay(oda, { kind: "mola", dalga: oda.dalga });
    }
  } else if (oda.durum === "mola") {
    oda.molaSure -= dt;
    if (oda.molaSure <= 0) yeniDalga(oda);
  }

  const canlilar = [...oda.oyuncular.values()].filter(p => p.canli);
  if (canlilar.length === 0) {
    bitir(oda);
    return;
  }

  const hiz = 55 + oda.dalga * 4;
  for (const z of oda.zombiler) {
    let en = null, ed = Infinity;
    for (const p of canlilar) {
      const d = Math.hypot(p.x - z.x, p.y - z.y);
      if (d < ed) { ed = d; en = p; }
    }
    z.bekle = Math.max(0, z.bekle - dt);
    if (ed > 22) {
      z.x += ((en.x - z.x) / ed) * hiz * dt;
      z.y += ((en.y - z.y) / ed) * hiz * dt;
      engelCoz(z, ZOMBI_R);
    } else if (z.bekle <= 0) {
      en.hp -= 8;
      z.bekle = 0.8;
      if (en.hp <= 0) {
        en.hp = 0;
        en.canli = false;
        olay(oda, { kind: "oldu", ad: en.name });
      }
    }
  }
}
function snapGonder(oda) {
  odayaYay(oda, {
    type: "snap",
    durum: oda.durum,
    dalga: oda.dalga,
    mola: Math.ceil(oda.molaSure || 0),
    oyuncular: [...oda.oyuncular.values()].map(p => ({
      id: p.id, name: p.name,
      x: Math.round(p.x), y: Math.round(p.y),
      hp: p.hp, skor: p.skor, puan: p.puan,
      canli: p.canli, silah: p.silah,
      mermi: p.mermi, sarjor: SILAHLAR[p.silah].sarjor
    })),
    zombiler: oda.zombiler.map(z => ({
      id: z.id, x: Math.round(z.x), y: Math.round(z.y), hp: Math.round(z.hp), max: z.max
    }))
  });
}

// ---------- Silah, sandÄ±k ----------
function isinVur(oda, p, aci, s) {
  const dx = Math.cos(aci), dy = Math.sin(aci);
  let hedef = null, hedefT = Infinity;
  for (const z of oda.zombiler) {
    if (z.hp <= 0) continue;
    const rx = z.x - p.x, ry = z.y - p.y;
    const t = rx * dx + ry * dy;
    if (t < 0 || t > s.menzil) continue;
    const dik = Math.abs(rx * dy - ry * dx);
    if (dik <= ZOMBI_R && t < hedefT) { hedefT = t; hedef = z; }
  }
  if (hedef) {
    hedef.hp -= s.hasar;
    p.skor += 10;
    p.puan += 10;
    if (hedef.hp <= 0) {
      p.skor += 90;
      p.puan += 90;
      olay(oda, { kind: "oldurdu", ad: p.name });
    }
  }
}
function ates(oda, p, aci) {
  if (!p.canli || oda.durum !== "dalga" || p.mermi <= 0) return;
  const s = SILAHLAR[p.silah];
  const simdi = Date.now();
  if (simdi - p.sonAtes < s.hiz - 15) return;
  p.sonAtes = simdi;
  p.mermi--;
  for (let i = 0; i < s.pellet; i++) {
    const sapma = s.pellet > 1
      ? (i / (s.pellet - 1) - 0.5) * 2 * s.yayilma
      : (Math.random() - 0.5) * 2 * s.yayilma;
    isinVur(oda, p, aci + sapma, s);
  }
  oda.zombiler = oda.zombiler.filter(z => z.hp > 0);
}
function sandikAc(oda, p) {
  if (!p.canli || oda.durum !== "dalga") return;
  if (Math.hypot(p.x - SANDIK.x, p.y - SANDIK.y) > 90) return;
  if (p.puan < SANDIK.fiyat) {
    gonder(p.ws, { type: "olay", kind: "yetersiz" });
    return;
  }
  p.puan -= SANDIK.fiyat;
  const yeni = SANDIK_SILAHLARI[Math.floor(Math.random() * SANDIK_SILAHLARI.length)];
  p.silah = yeni;
  p.mermi = SILAHLAR[yeni].sarjor;
  olay(oda, { kind: "sandik", ad: p.name, silah: yeni });
}

// ---------- Ana dÃ¶ngÃ¼ ----------
let sonZaman = Date.now();
setInterval(() => {
  const simdi = Date.now();
  const dt = Math.min(0.2, (simdi - sonZaman) / 1000);
  sonZaman = simdi;
  for (const oda of odalar.values()) {
    if (!oda.basladi) continue;
    odaTick(oda, dt);
    if (oda.basladi) {
      oda.snapSayac = (oda.snapSayac || 0) + 1;
      if (oda.snapSayac % 2 === 0) snapGonder(oda);
    }
  }
}, TICK_MS);

// ---------- BaÄŸlantÄ±lar ----------
const wss = new WebSocketServer({ port: PORT });

wss.on("connection", ws => {
  ws.id = "p" + sayac++;
  ws.oda = null;
  ws.isim = "";

  dogrulamaEkle(ws);
  ws.on("message", raw => {
    let m;
    try { m = JSON.parse(raw.toString()); } catch (_) { return; }
    if (!m || typeof m.type !== "string") return;

    const oda = ws.oda;
    const p = oda ? oda.oyuncular.get(ws.id) : null;

    switch (m.type) {
      case "create": {
        if (oda) return;
        const yeni = {
          kod: yeniKod(), kurucu: ws.id, basladi: false, durum: "bekle",
          dalga: 0, oyuncular: new Map(), zombiler: [], zid: 1,
          spawnKalan: 0, spawnZamani: 0, molaSure: 0, spawnSayaci: 0, snapSayac: 0
        };
        odalar.set(yeni.kod, yeni);
        odayaKatil(ws, yeni, m.name);
        break;
      }

      case "join": {
        if (oda) return;
        const hedef = odalar.get(metinTemizle(m.code, 5).toUpperCase());
        if (!hedef) return gonder(ws, { type: "error", message: "Oda bulunamadÄ±." });
        if (hedef.oyuncular.size >= MAX_OYUNCU) return gonder(ws, { type: "error", message: "Oda dolu." });
        odayaKatil(ws, hedef, m.name);
        break;
      }

      case "rejoin": {
        if (oda) return;
        const hedef = odalar.get(metinTemizle(m.code, 5).toUpperCase());
        const eski = hedef ? [...hedef.oyuncular.values()].find(q => q.token === m.token) : null;
        if (!eski) return gonder(ws, { type: "error", message: "Oturum bulunamadÄ±." });
        if (eski.timer) { clearTimeout(eski.timer); eski.timer = null; }
        if (eski.ws && eski.ws !== ws) {
          const onceki = eski.ws;
          onceki.oda = null;
          onceki.close();
        }
        eski.ws = ws;
        ws.id = eski.id;
        ws.oda = hedef;
        ws.isim = eski.name;
        gonder(ws, katilmaMesaji(hedef, eski));
        break;
      }

      case "start": {
        if (!oda || oda.kurucu !== ws.id || oda.basladi) return;
        oyunBaslat(oda);
        odayaYay(oda, {
          type: "start",
          players: [...oda.oyuncular.values()].map(q => ({ id: q.id, x: q.x, y: q.y }))
        });
        break;
      }

      case "move": {
        if (p) { p.x = sayi(m.x); p.y = sayi(m.y); }
        break;
      }

      case "shoot": {
        if (p && oda.basladi) ates(oda, p, Number(m.aci) || 0);
        break;
      }

      case "reload": {
        if (p && p.canli) p.mermi = SILAHLAR[p.silah].sarjor;
        break;
      }

      case "buy": {
        if (p) sandikAc(oda, p);
        break;
      }

      case "chat": {
        if (!oda) return;
        const metin = metinTemizle(m.text, 200);
        if (metin) odayaYay(oda, { type: "chat", from: ws.isim, text: metin });
        break;
      }

      case "leave": {
        if (!oda) return;
        ws.oda = null;
        if (p) {
          p.ws = null;
          if (p.timer) clearTimeout(p.timer);
          kaldirOyuncu(oda, p);
        }
        break;
      }
    }
  });

  ws.on("close", () => ayril(ws));
});

// BaÄŸlantÄ±yÄ± canlÄ± tut
setInterval(() => {
  wss.clients.forEach(c => { if (c.readyState === 1) c.ping(); });
}, 25000);

console.log(`robloxgo Game 1 sunucusu Ã§alÄ±ÅŸÄ±yor: port ${PORT}`);
