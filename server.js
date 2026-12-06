// robloxgo - Game 1 çok oyunculu sunucusu
// Kurulum:  npm init -y   ardından   npm install ws
// Çalıştır: node server.js
const { WebSocketServer } = require("ws");

const PORT = process.env.PORT || 8080;
const MAX_OYUNCU = 8;
const WORLD = 1600;
const KOD_KARAKTERLERI = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const SPAWNLAR = [
  [120, 120], [1480, 120], [120, 1480], [1480, 1480],
  [800, 120], [800, 1480], [120, 800], [1480, 800]
];

const odalar = new Map();
let sayac = 1;

function gonder(ws, veri) {
  if (ws.readyState === 1) ws.send(JSON.stringify(veri));
}

// haric: bu bağlantıya gönderme (gönderen kendi hareketini almasın diye)
function odayaYay(oda, veri, haric = null) {
  for (const p of oda.oyuncular.values()) {
    if (p.ws !== haric) gonder(p.ws, veri);
  }
}

function yeniKod() {
  let kod;
  do {
    kod = "";
    for (let i = 0; i < 5; i++) {
      kod += KOD_KARAKTERLERI[Math.floor(Math.random() * KOD_KARAKTERLERI.length)];
    }
  } while (odalar.has(kod));
  return kod;
}

function metinTemizle(s, max) {
  return String(s || "").replace(/[<>]/g, "").trim().slice(0, max);
}

function sayi(v) {
  return Math.max(0, Math.min(WORLD, Number(v) || 0));
}

function oyuncuListesi(oda) {
  return [...oda.oyuncular.values()].map(p => ({ id: p.id, name: p.name, x: p.x, y: p.y }));
}

function spawnAta(p, oda) {
  const s = SPAWNLAR[oda.spawnSayaci++ % SPAWNLAR.length];
  p.x = s[0];
  p.y = s[1];
}

function odayaKatil(ws, oda, isim) {
  const p = { id: ws.id, name: metinTemizle(isim, 16) || "Oyuncu", x: 800, y: 800, ws };
  ws.oda = oda;
  ws.isim = p.name;
  oda.oyuncular.set(p.id, p);
  if (oda.basladi) spawnAta(p, oda);

  gonder(ws, {
    type: "joined",
    code: oda.kod,
    id: p.id,
    host: oda.kurucu,
    started: oda.basladi,
    self: { x: p.x, y: p.y },
    players: oyuncuListesi(oda)
  });
  odayaYay(oda, { type: "playerJoined", player: { id: p.id, name: p.name, x: p.x, y: p.y } }, ws);
  console.log(`[${oda.kod}] ${p.name} katıldı (${oda.oyuncular.size}/${MAX_OYUNCU})`);
}

function ayril(ws) {
  const oda = ws.oda;
  if (!oda) return;
  ws.oda = null;
  oda.oyuncular.delete(ws.id);

  if (oda.oyuncular.size === 0) {
    odalar.delete(oda.kod);
    console.log(`[${oda.kod}] oda kapandı`);
    return;
  }
  if (oda.kurucu === ws.id) {
    oda.kurucu = oda.oyuncular.keys().next().value;
  }
  odayaYay(oda, { type: "playerLeft", id: ws.id, host: oda.kurucu });
  console.log(`[${oda.kod}] ${ws.isim} ayrıldı`);
}

const wss = new WebSocketServer({ port: PORT });

wss.on("connection", ws => {
  ws.id = "p" + sayac++;
  ws.oda = null;
  ws.isim = "";

  ws.on("message", raw => {
    let m;
    try { m = JSON.parse(raw.toString()); } catch { return; }
    if (!m || typeof m.type !== "string") return;

    const oda = ws.oda;

    switch (m.type) {
      case "create": {
        if (oda) return;
        const yeni = {
          kod: yeniKod(),
          kurucu: ws.id,
          basladi: false,
          spawnSayaci: 0,
          oyuncular: new Map()
        };
        odalar.set(yeni.kod, yeni);
        odayaKatil(ws, yeni, m.name);
        break;
      }

      case "join": {
        if (oda) return;
        const hedef = odalar.get(metinTemizle(m.code, 5).toUpperCase());
        if (!hedef) return gonder(ws, { type: "error", message: "Oda bulunamadı." });
        if (hedef.oyuncular.size >= MAX_OYUNCU) return gonder(ws, { type: "error", message: "Oda dolu." });
        odayaKatil(ws, hedef, m.name);
        break;
      }

      case "start": {
        if (!oda || oda.kurucu !== ws.id || oda.basladi) return;
        oda.basladi = true;
        for (const p of oda.oyuncular.values()) spawnAta(p, oda);
        odayaYay(oda, { type: "start", players: oyuncuListesi(oda) });
        console.log(`[${oda.kod}] oyun başladı`);
        break;
      }

      case "move": {
        if (!oda) return;
        const p = oda.oyuncular.get(ws.id);
        if (!p) return;
        p.x = sayi(m.x);
        p.y = sayi(m.y);
        odayaYay(oda, { type: "state", id: p.id, x: p.x, y: p.y }, ws);
        break;
      }

      case "chat": {
        if (!oda) return;
        const metin = metinTemizle(m.text, 200);
        if (metin) odayaYay(oda, { type: "chat", from: ws.isim, text: metin });
        break;
      }
    }
  });

  ws.on("close", () => ayril(ws));
});

// Bağlantıyı canlı tut (ücretsiz barındırma servisleri boşta kalan bağlantıları kesebilir)
setInterval(() => {
  wss.clients.forEach(c => { if (c.readyState === 1) c.ping(); });
}, 25000);

console.log(`robloxgo Game 1 sunucusu çalışıyor: port ${PORT}`);
