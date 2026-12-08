// robloxgo - PvP arena sunucusu v2 (silahlar, can konteyner, takım skoru)
const { WebSocketServer } = require("ws");
const { dogrulamaEkle } = require("./dogrula");

const PORT = process.env.PORT || 8082;
sabit MAX_OYUNCU = 12;
const DUNYA = 1600;
sabit R = 14;
sabit CAN = 100;
sabit OLUM_MS = 3000;
const HEDEF_SKOR = 15;
sabit BITIS_MS = 8000;
sabit TICK_MS = 100;
sabit KOPUK_MS = 90000;
sabit PAKET_SAYI = 3;
const PAKET_YENILEME_MS = 15000;
sabit PAKET_KUTUSU = 50;
const SARJ_MS = 1500;
const KOD = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

sabit SILAHLAR = {
  tabanca: { ilan: "Tabanca", hasar: 25, hız: 400, sarjor: 12, menzil: 520, yayılma: 0 },
  smg: { ilan: "SMG", hasar: 12, hız: 90, sarjor: 40, menzil: 450, yayılım: 0.07 },
  tufek: { ilan: "Tüfek", hasar: 40, hız: 500, sarjor: 8, menzil: 900, yayılma: 0 }
};
const SILAH_NO = { 1: "tabanca", 2: "smg", 3: "tufek" };

sabit ENGELLER = [
  { x: 500, y: 300, w: 60, h: 260 }, { x: 500, y: 1040, w: 60, h: 260 },
  { x: 1040, y: 300, w: 60, h: 260 }, { x: 1040, y: 1040, w: 60, h: 260 },
  { x: 760, y: 700, w: 80, h: 200 },
  { x: 300, y: 760, w: 120, h: 80 }, { x: 1180, y: 760, w: 120, h: 80 }
];
sabit SPAWN = {
  kırmızı: [[120, 400], [120, 800], [120, 1200]],
  mavi: [[1480, 400], [1480, 800], [1480, 1200]]
};

sabitler = yeni Map();
sayac = 1 olsun;

// ---------- Yardımcılar ----------
const gonder = (ws, v) => { if (ws && ws.readyState === 1) ws.send(JSON.stringify(v)); };
const yay = (oda, v, haric = null) => {
  for (const p of oda.oyuncular.values()) if (p.ws && p.ws !== haric) gonder(p.ws, v);
};
const bildirim = (p, mesaj) => gonder(p.ws, { type: "bildir", mesaj });
const sinirla = (v, a, b) => Math.max(a, Math.min(b, v));
const temiz = (s, n) => String(s || "").replace(/[<>]/g, "").trim().slice(0, n);
const rastgele = n => Math.floor(Math.random() * n);
const token = () => Math.random().toString(36).slice(2) + Date.now().toString(36);

fonksiyon engelde(x, y) {
  ENGELLER.some(o => x >= ox - R && x <= ox + ow + R && y >= oy - R && y <= oy + oh + R) ifadesini döndürün.
}

rastgeleBos() fonksiyonu {
  for (let i = 0; i < 50; i++) {
    const x = 80 + rastgele(DUNYA - 160), y = 80 + rastgele(DUNYA - 160);
    Eğer (!engelde(x, y)) ise, x ve y değerlerini döndür;
  }
  return { x: DÜNYA / 2, y: DÜNYA / 2 };
}

kodUret() fonksiyonu {
  let k;
  yap {
    k = "";
    for (let i = 0; i < 5; i++) k += KOD[rastgele(KOD.uzunluk)];
  } while (odalar.has(k));
  k'yi döndür;
}

function takimSec(oda) {
  k = 0, m = 0 olsun;
  for (const p of oda.oyuncular.values()) { if (p.takim === "kirmizi") k++; aksi halde m++; }
  dönüş k <= m ? "kırmızı" : "mavi";
}

fonksiyon spawnAta(p) {
  const s = SPAWN[p.takim][rastgele(SPAWN[p.takim].length)];
  px = s[0];
  py = s[1];
  p.hp = CAN;
  p.olu = false;
  p.oluZaman = 0;
  p.korumaBitis = Date.now() + 2000;
}

fonksiyon silahSifirla(p) {
  p.silah = "tabanca";
  p.mermi = SILAHLAR.tabanca.sarjor;
  p.sarjEnd = 0;
}

function yeniOyuncu(ws, isim, oda) {
  sabit p = {
    id: ws.id, token: token(), name: temiz(isim, 14) || "Oyuncu",
    takim: takimSec(oda), x: 0, y: 0, aci: 0,
    hp: CAN, olu: false, oluZaman: 0,
    öldürme: 0, olum: 0, sonAtes: 0,
    ws, zamanlayıcı: null
  };
  silahSifirla(p);
  spawnAta(p);
  return p;
}

function odaKur(ad) {
  return {
    kod: kodUret(), ad: temiz(ad, 20) || "Oda",
    oyuncular: yeni Harita(), skor: { kirmizi: 0, mavi: 0 },
    durum: "oyun", kazanan: null, bitisZaman: 0,
    alımlar: Array.from({ uzunluk: PAKET_SAYI }, () => {
      sabit n = rastgeleBos();
      return { x: nx, y: ny, aktif: true, yeniden: 0 };
    })
  };
}

function katilmaMesaji(oda, p) {
  return {
    tür: "katıldı", kod: oda.kod, kimlik: p.id, belirteç: p.token, takim: p.takim,
    self: { x: px, y: py }, Engeller: ENGELLER, dünya: DUNYA,
    skor: oda.skor, durum: oda.durum, kazanan: oda.kazanan
  };
}

function onlarınKatil(ws, oda, isim) {
  const p = yeniOyuncu(ws, isim, oda);
  ws.oda = oda;
  oda.oyuncular.set(p.id, p);
  gonder(ws, katilmaMesaji(oda, p));
  yay(oda, { type: "ayırıldı", katıldı: p.name }, ws);
}

fonksiyon kaldir(oda, p) {
  eğer (p.ws) ise geri dön;
  oda.oyuncular.delete(p.id);
  if (oda.oyuncular.size === 0) { odalar.delete(oda.kod); geri dönmek; }
  yay(oda, { type: "ayırıldı", reklam: p.name });
}

function ayril(ws) {
  sabit oda = ws.oda;
  eğer (!oda) ise geri dön;
  ws.oda = null;
  const p = oda.oyuncular.get(ws.id);
  Eğer (!p || p.ws !== ws) ise, geri dön;
  p.ws = null;
  p.timer = setTimeout(() => kaldir(oda, p), KOPUK_MS);
}

// ---------- Savaş ----------
fonksiyon ates(oda, p, aci) {
  if (oda.durum !== "oyun" || p.olu) return;
  sabit s = SILAHLAR[p.silah];
  const simdi = Date.now();
  eğer (p.mermi <= 0) {
    if (!p.sarjEnd) p.sarjEnd = simdi + SARJ_MS;
    if (simdi >= p.sarjEnd) { p.mermi = s.sarjor; p.sarjEnd = 0; }
    return;
  }
  if (simdi - p.sonAtes < s.hiz - 10) return;
  p.sonAtes = simdi;
  p.mermi--;

  const a = aci + (s.yayilma ? (Math.random() - 0.5) * 2 * s.yayilma : 0);
  sabit dx = Math.cos(a), dy = Math.sin(a);
  for (let t = 0; t < s.menzil; t += 6) {
    sabit x = px + dx * t, y = py + dy * t;
    if (x < 0 || y < 0 || x > DÜNYA || y > DÜNYA || engelde(x, y)) return;
    for (od.oyuncular.values()'un sabit h'si) {
      if (h === p || h.olu || h.takim === p.takim || Date.now() < h.korumaBitis) devam et;
      if (Math.hypot(hx - x, hy - y) <= R + 2) {
        vur(oda, p, h, s.hasar);
        return;
      }
    }
  }
}

function vur(oda, p, h, hasar) {
  h.hp -= hasar;
  Eğer (h.hp > 0) ise geri dön;
  h.hp = 0;
  h.olu = true;
  h.oluZaman = Date.now();
  h.olum++;
  p.kill++;
  oda.skor[p.takim]++;
  yay(oda, { type: "olay", tür: "oldu", katil: p.name, katilTakim: p.takim, kurban: h.name, silah: SILAHLAR[p.silah].ad });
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
  oda.skor = { kırmızı: 0, mavi: 0 };
  for (const p of oda.oyuncular.values()) {
    p.kill = 0;
    sütun = 0;
    silahSifirla(p);
    spawnAta(p);
  }
  yay(oda, { type: "olay", kind: "yeniTur" });
}

// ---------- Anlık durum ----------
function anlik(oda) {
  const simdi = Date.now();
  yay(oda, {
    tür: "snap",
    durum: oda.durum,
    skor: oda.skor,
    döndü: oda.kazanan,
    bitisKalan: oda.durum === "bitti" ? Math.max(0, Math.ceil((BITIS_MS - (simdi - oda.bitisZaman)) / 1000)) : 0,
    pickups: oda.pickups.filter(q => q.aktif).map(q => ({ x: Math.round(qx), y: Math.round(qy) })),
    oyuncular: [...oda.oyuncular.values()].map(p => ({
      id: p.id, name: p.name, takim: p.takim,
      x: Math.round(px), y: Math.round(py), aci: Number(p.aci.toFixed(2)),
      hp: p.hp, olu: p.olu,
      doguma: p.olu ? Math.max(0, Math.ceil((OLUM_MS - (simdi - p.oluZaman)) / 1000)) : 0,
      öldür: p.kill, olum: p.olum, mermi: p.mermi,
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
        if (p.olu && simdi - p.oluZaman > OLUM_MS) SpawnAta(p);
      }
    }
    (oda.pickups'ın sabit q'su için) {
      if (!q.aktif && simdi >= q.yeniden) {
        sabit n = rastgeleBos();
        qx = nx; qy = ny; q.aktif = true;
      }
    }
    anlık(oda);
  }
}, TICK_MS);

// ---------- Bağlantılar ----------
const wss = new WebSocketServer({ port: PORT });

wss.on("connection", ws => {
  ws.id = "p" + sayac++;
  ws.oda = null;

  dogrulamaEkle(ws);
  ws.on("mesaj", ham => {
    m'ye izin ver;
    try { m = JSON.parse(raw.toString()); } catch (_) { return; }
    Eğer m'nin türü "string" değilse, işlemi sonlandır;

    sabit oda = ws.oda;
    sabit p = oda ? oda.oyuncular.get(ws.id) : null;

    switch (m.type) {
      "oluştur" durumu: {
        eğer (oda) ise geri dön;
        const yeni = odaKur(m.oda);
        odalar.set(yeni.kod, yeni);
        odayaKatil(ws, yeni, m.name);
        kesme;
      }
      "liste" durumu: {
        gonder(ws, {
          tür: "liste",
          odalar: [...odalar.values()].filter(o => o.oyuncular.size > 0).map(o => ({
            kod: o.kod, ad: o.ad, oyuncu: o.oyuncular.size, max: MAX_OYUNCU, durum: o.durum
          }))
        });
        kesme;
      }
      "join" durumunda: {
        eğer (oda) ise geri dön;
        const hedef = odalar.get(temiz(m.code, 5).toUpperCase());
        if (!hedef) return gonder(ws, { type: "error", message: "Oda başarısız oldu." });
        if (hedef.oyuncular.size >= MAX_OYUNCU) return gonder(ws, { type: "error", message: "Oda dolu." });
        odayaKatil(ws, hedef, m.name);
        kesme;
      }
      "rejoin" durumu: {
        eğer (oda) ise geri dön;
        const hedef = odalar.get(temiz(m.code, 5).toUpperCase());
        const eski = hedef ? [...hedef.oyuncular.values()].find(q => q.token === m.token) : null;
        if (!eski) return gonder(ws, { type: "error", message: "Oturum başarısız oldu." });
        Eğer eski.timer mevcutsa, eski.timer'ı temizleyip eski.timer'ı boş bırakıyoruz.
        eğer (eski.ws && eski.ws !== ws) {
          const onceki = eski.ws;
          onceki.oda = null;
          onceki.close();
        }
        eski.ws = ws;
        ws.id = eski.id;
        ws.oda = hedef;
        gonder(ws, katilmaMesaji(hedef, eski));
        kesme;
      }
      "taşı" durumu: {
        if (!p || p.olu) break;
        const nx = sinirla(Sayı(mx) || 0, R, DUNYA - R);
        const ny = sinirla(Number(my) || 0, R, DUNYA - R);
        if (!engelde(nx, ny)) { px = nx; py = yeni; }
        p.aci = Number(m.aci) || 0;
        (oda.pickups'ın sabit q'su için) {
          if (q.aktif && Math.hypot(qx - px, qy - py) < 24) {
            q.aktif = false;
            q.yeniden = Date.now() + PAKET_YENILEME_MS;
            eğer (p.hp < CAN) {
              p.hp = Math.min(CAN, p.hp + PAKET_CAN);
              bildir(p, "+" + PAKET_CAN + " paketleyebilir");
            }
          }
        }
        kesme;
      }
      "shoot" durumu: {
        if (p) ates(oda, p, Number(m.aci) || 0);
        kesme;
      }
      "silah" durumu: {
        if (!p || p.olu) break;
        const ad = SILAH_NO[Number(m.no)];
        eğer (!ad) break;
        p.silah = reklam;
        p.mermi = SILAHLAR[ad].sarjor;
        p.sarjEnd = 0;
        bildir(p, SILAHLAR[ad].ad + " seçildi");
        kesme;
      }
      "yeniden yükle" durumu: {
        if (p && p.mermi < SILAHLAR[p.silah].sarjor) {
          p.mermi = SILAHLAR[p.silah].sarjor;
          p.sarjEnd = 0;
        }
        kesme;
      }
      "chat" durumu: {
        Eğer (!oda || !p) ise geri dön;
        const metin = temiz(m.text, 200);
        if (metin) yay(oda, { type: "chat", from: p.name, takim: p.takim, text: metin });
        kesme;
      }
      "ayrıl" durumu: {
        eğer (!oda) ise geri dön;
        ws.oda = null;
        eğer (p) {
          p.ws = null;
          if (p.timer) clearTimeout(p.timer);
          kaldır(oda, p);
        }
        kesme;
      }
    }
  });

  ws.on("close", () => ayril(ws));
});

setInterval(() => {
  wss.clients.forEach(c => { if (c.readyState === 1) c.ping(); });
}, 25000);

console.log(`robloxgo PvP sunucusu çalışıyor: port ${PORT}`);
