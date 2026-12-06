// robloxgo - PvP arena sunucusu v2 (silahlar, can paketleri, takım skoru)
const { WebSocketServer } = require("ws");

const PORT = process.env.PORT || 8082;
const MAX_OYUNCU = 12;
const DUNYA = 1600;
const R = 14;
const CAN = 100;
const OLUM_MS = 3000;
const HEDEF_SKOR = 15;
const BITIS_MS = 8000;
const TICK_MS = 100;
const KOPUK_MS = 10000;
const PAKET_SAYI = 3;
const PAKET_YENILEME_MS = 15000;
const PAKET_CAN = 50;
const SARJ_MS = 1500;
const KOD = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

const SILAHLAR = {
  tabanca: { ad: "Tabanca", hasar: 25, hiz: 400, sarjor: 12, menzil: 520, yayilma: 0 },
  smg: { ad: "SMG", hasar: 12, hiz: 90, sarjor: 40, menzil: 450, yayilma: 0.07 },
  tufek: { ad: "Tüfek", hasar: 40, hiz: 500, sarjor: 8, menzil: 900, yayilma: 0 }
};
const SILAH_NO = { 1: "tabanca", 2: "smg", 3: "tufek" };

const ENGELLER = [
  { x: 500, y: 300, w: 60, h: 260 }, { x: 500, y: 1040, w: 60, h: 260 },
  { x: 1040, y: 300, w: 60, h: 260 }, { x: 1040, y: 1040, w: 60, h: 260 },
  { x: 760, y: 700, w: 80, h: 200 },
  { x: 300, y: 760, w: 120, h: 80 }, { x: 1180, y: 760, w: 120, h: 80 }
];
const SPAWN = {
  kirmizi: [[120, 400], [120, 800], [120, 1200]],
  mavi: [[1480, 400], [1480, 800], [1480, 1200]]
};

const odalar = new Map();
let sayac = 1;

// ---------- Yardımcılar ----------
const gonder = (ws, v) => { if (ws && ws.readyState === 1) ws.send(JSON.stringify(v)); };
const yay = (oda, v, haric = null) => {
  for (const p of oda.oyuncular.values()) if (p.ws && p.ws !== haric) gonder(p.ws, v);
};
const bildir = (p, mesaj) => gonder(p.ws, { type: "bildir", mesaj });
const sinirla = (v, a, b) => Math.max(a, Math.min(b, v));
const temiz = (s, n) => String(s || "").replace(/[<>]/g, "").trim().slice(0, n);
const rastgele = n => Math.floor(Math.random() * n);
const token = () => Math.random().toString(36).slice(2) + Date.now().toString(36);

function engelde(x, y) {
  return ENGELLER.some(o => x >= o.x - R && x <= o.x + o.w + R && y >= o.y - R && y <= o.y + o.h + R);
}

function rastgeleBos() {
  for (let i = 0; i < 50; i++) {
    const x = 80 + rastgele(DUNYA - 160), y = 80 + rastgele(DUNYA - 160);
    if (!engelde(x, y)) return { x, y };
  }
  return { x: DUNYA / 2, y: DUNYA / 2 };
}

function kodUret() {
  let k;
  do {
    k = "";
    for (let i = 0; i < 5; i++) k += KOD[rastgele(KOD.length)];
  } while (odalar.has(k));
  return k;
}

function takimSec(oda) {
  let k = 0, m = 0;
  for (const p of oda.oyuncular.values()) { if (p.takim === "kirmizi") k++; else m++; }
  return k <= m ? "kirmizi" : "mavi";
}

function spawnAta(p) {
  const s = SPAWN[p.takim][rastgele(SPAWN[p.takim].length)];
  p.x = s[0];
  p.y = s[1];
  p.hp = CAN;
  p.olu = false;
  p.oluZaman = 0;
  p.korumaBitis = Date.now() + 2000;
}

function silahSifirla(p) {
  p.silah = "tabanca";
  p.mermi = SILAHLAR.tabanca.sarjor;
  p.sarjEnd = 0;
}

function yeniOyuncu(ws, isim, oda) {
  const p = {
    id: ws.id, token: token(), name: temiz(isim, 14) || "Oyuncu",
    takim: takimSec(oda), x: 0, y: 0, aci: 0,
    hp: CAN, olu: false, oluZaman: 0,
    kill: 0, olum: 0, sonAtes: 0,
    ws, timer: null
  };
  silahSifirla(p);
  spawnAta(p);
  return p;
}

function odaKur(ad) {
  return {
    kod: kodUret(), ad: temiz(ad, 20) || "Oda",
    oyuncular: new Map(), skor: { kirmizi: 0, mavi: 0 },
    durum: "oyun", kazanan: null, bitisZaman: 0,
    pickups: Array.from({ length: PAKET_SAYI }, () => {
      const n = rastgeleBos();
      return { x: n.x, y: n.y, aktif: true, yeniden: 0 };
    })
  };
}

function katilmaMesaji(oda, p) {
  return {
    type: "joined", code: oda.kod, id: p.id, token: p.token, takim: p.takim,
    self: { x: p.x, y: p.y }, engeller: ENGELLER, dunya: DUNYA,
    skor: oda.skor, durum: oda.durum, kazanan: oda.kazanan
  };
}

function odayaKatil(ws, oda, isim) {
  const p = yeniOyuncu(ws, isim, oda);
  ws.oda = oda;
  oda.oyuncular.set(p.id, p);
  gonder(ws, katilmaMesaji(oda, p));
  yay(oda, { type: "ayrildi", katildi: p.name }, ws);
}

function kaldir(oda, p) {
  if (p.ws) return;
  oda.oyuncular.delete(p.id);
  if (oda.oyuncular.size === 0) { odalar.delete(oda.kod); return; }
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

// ---------- Savaş ----------
function ates(oda, p, aci) {
  if (oda.durum !== "oyun" || p.olu) return;
  const s = SILAHLAR[p.silah];
  const simdi = Date.now();
  if (p.mermi <= 0) {
    if (!p.sarjEnd) p.sarjEnd = simdi + SARJ_MS;
    if (simdi >= p.sarjEnd) { p.mermi = s.sarjor; p.sarjEnd = 0; }
    return;
  }
  if (simdi - p.sonAtes < s.hiz - 10) return;
  p.sonAtes = simdi;
  p.mermi--;

  const a = aci + (s.yayilma ? (Math.random() - 0.5) * 2 * s.yayilma : 0);
  const dx = Math.cos(a), dy = Math.sin(a);
  for (let t = 0; t < s.menzil; t += 6) {
    const x = p.x + dx * t, y = p.y + dy * t;
    if (x < 0 || y < 0 || x > DUNYA || y > DUNYA || engelde(x, y)) return;
    for (const h of oda.oyuncular.values()) {
      if (h === p || h.olu || h.takim === p.takim || Date.now() < h.korumaBitis) continue;
      if (Math.hypot(h.x - x, h.y - y) <= R + 2) {
        vur(oda, p, h, s.hasar);
        return;
      }
    }
  }
}

function vur(oda, p, h, hasar) {
  h.hp -= hasar;
  if (h.hp > 0) return;
  h.hp = 0;
  h.olu = true;
  h.oluZaman = Date.now();
  h.olum++;
  p.kill++;
  oda.skor[p.takim]++;
  yay(oda, { type: "olay", kind: "oldu", katil: p.name, katilTakim: p.takim, kurban: h.name, silah: SILAHLAR[p.silah].ad });
  if (oda.skor[p.takim] >= HEDEF_SKOR) {
    oda.durum = "bitti";
    oda.kazanan = p.takim;
    oda.bitisZaman = Date.now();
    yay(oda, { type: "olay", kind: "bitti", kazanan: p.takim });
  }
}

function yeniTur(oda) {
  oda.durum = "oyun";
  oda.kazanan = null;
  oda.skor = { kirmizi: 0, mavi: 0 };
  for (const p of oda.oyuncular.values()) {
    p.kill = 0;
    p.olum = 0;
    silahSifirla(p);
    spawnAta(p);
  }
  yay(oda, { type: "olay", kind: "yeniTur" });
}

// ---------- Anlık durum ----------
function anlik(oda) {
  const simdi = Date.now();
  yay(oda, {
    type: "snap",
    durum: oda.durum,
    skor: oda.skor,
    kazanan: oda.kazanan,
    bitisKalan: oda.durum === "bitti" ? Math.max(0, Math.ceil((BITIS_MS - (simdi - oda.bitisZaman)) / 1000)) : 0,
    pickups: oda.pickups.filter(q => q.aktif).map(q => ({ x: Math.round(q.x), y: Math.round(q.y) })),
    oyuncular: [...oda.oyuncular.values()].map(p => ({
      id: p.id, name: p.name, takim: p.takim,
      x: Math.round(p.x), y: Math.round(p.y), aci: Number(p.aci.toFixed(2)),
      hp: p.hp, olu: p.olu,
      doguma: p.olu ? Math.max(0, Math.ceil((OLUM_MS - (simdi - p.oluZaman)) / 1000)) : 0,
      kill: p.kill, olum: p.olum, mermi: p.mermi,
      silah: p.silah, sarjor: SILAHLAR[p.silah].sarjor, hiz: SILAHLAR[p.silah].hiz
    }))
  });
}

setInterval(() => {
  const simdi = Date.now();
  for (const oda of odalar.values()) {
    if (oda.durum === "bitti" && simdi - oda.bitisZaman > BITIS_MS) yeniTur(oda);
    if (oda.durum === "oyun") {
      for (const p of oda.oyuncular.values()) {
        if (p.olu && simdi - p.oluZaman > OLUM_MS) spawnAta(p);
      }
    }
    for (const q of oda.pickups) {
      if (!q.aktif && simdi >= q.yeniden) {
        const n = rastgeleBos();
        q.x = n.x; q.y = n.y; q.aktif = true;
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
        gonder(ws, {
          type: "liste",
          odalar: [...odalar.values()].filter(o => o.oyuncular.size > 0).map(o => ({
            kod: o.kod, ad: o.ad, oyuncu: o.oyuncular.size, max: MAX_OYUNCU, durum: o.durum
          }))
        });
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
        if (!p || p.olu) break;
        const nx = sinirla(Number(m.x) || 0, R, DUNYA - R);
        const ny = sinirla(Number(m.y) || 0, R, DUNYA - R);
        if (!engelde(nx, ny)) { p.x = nx; p.y = ny; }
        p.aci = Number(m.aci) || 0;
        for (const q of oda.pickups) {
          if (q.aktif && Math.hypot(q.x - p.x, q.y - p.y) < 24) {
            q.aktif = false;
            q.yeniden = Date.now() + PAKET_YENILEME_MS;
            if (p.hp < CAN) {
              p.hp = Math.min(CAN, p.hp + PAKET_CAN);
              bildir(p, "+" + PAKET_CAN + " can paketi");
            }
          }
        }
        break;
      }
      case "shoot": {
        if (p) ates(oda, p, Number(m.aci) || 0);
        break;
      }
      case "silah": {
        if (!p || p.olu) break;
        const ad = SILAH_NO[Number(m.no)];
        if (!ad) break;
        p.silah = ad;
        p.mermi = SILAHLAR[ad].sarjor;
        p.sarjEnd = 0;
        bildir(p, SILAHLAR[ad].ad + " seçildi");
        break;
      }
      case "reload": {
        if (p && p.mermi < SILAHLAR[p.silah].sarjor) {
          p.mermi = SILAHLAR[p.silah].sarjor;
          p.sarjEnd = 0;
        }
        break;
      }
      case "chat": {
        if (!oda || !p) return;
        const metin = temiz(m.text, 200);
        if (metin) yay(oda, { type: "chat", from: p.name, takim: p.takim, text: metin });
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

console.log(`robloxgo PvP sunucusu çalışıyor: port ${PORT}`);
