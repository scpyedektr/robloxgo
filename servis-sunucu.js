// robloxgo - Servis ve API Key Sunucusu (Port 8086)
const http = require("http");
const url = require("url");

const PORT = 8086;

// GEÇİCİ API KEY LİSTESİ (İleride Firebase'e bağlanacak)
const API_KEYS = {
  "robloxgo-test-key-123": { kullanici: "test_kullanici", yetki: "tam" }
};

function yanit(res, kod, veri) {
  res.writeHead(kod, { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" });
  res.end(JSON.stringify(veri));
}

http.createServer((req, res) => {
  const parsed = url.parse(req.url, true);
  const path = parsed.pathname;
  const query = parsed.query;

  // CORS destek
  if (req.method === "OPTIONS") {
    res.writeHead(204, {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, Authorization"
    });
    return res.end();
  }

  // Korumalı Servisler İçin Key Kontrolü (Discord'dan alınacak)
  const keyKontrol = () => {
    const key = query.key || req.headers["authorization"];
    if (!key || !API_KEYS[key]) return null;
    return API_KEYS[key];
  };

  // 1. Servis: Oyuncu Adı (Key Gerekmez - Herkese Açık)
  if (path.startsWith("/service/playername/")) {
    const username = path.split("/").pop();
    return yanit(res, 200, { basarili: true, kullaniciAdi: username, mesaj: "Oyuncu bulundu." });
  }

  // 2. Servis: Oyuncu Zamanı (Key Gerekir)
  if (path === "/service/playertime") {
    if (!keyKontrol()) return yanit(res, 401, { basarili: false, hata: "Geçersiz API Key! Discord'dan key almalısın." });
    return yanit(res, 200, { basarili: true, zaman: new Date().toISOString(), unix: Date.now() });
  }

  // 3. Servis: Link / Open Web (Key Gerekir)
  if (path === "/service/openwebservice" || path === "/service/linkservice") {
    if (!keyKontrol()) return yanit(res, 401, { basarili: false, hata: "Geçersiz API Key! Discord'dan key almalısın." });
    const hedefUrl = query.url;
    if (!hedefUrl) return yanit(res, 400, { basarili: false, hata: "URL belirtilmedi." });
    
    // Güvenlik: Sadece izin verilen siteleri aç
    if (!hedefUrl.startsWith("https://")) return yanit(res, 400, { basarili: false, hata: "Sadece HTTPS desteklenir." });
    
    return yanit(res, 200, { basarili: true, acilacakUrl: hedefUrl, mesaj: "Web servisi tetiklendi." });
  }

  // 4. Servis: Key Alma / Kontrol Etme (Test için)
  if (path === "/service/key") {
    const girilenKey = path.split("/").pop() || query.key;
    if (API_KEYS[girilenKey]) {
      return yanit(res, 200, { basarili: true, mesaj: "Key geçerli.", key: girilenKey });
    }
    return yanit(res, 401, { basarili: false, hata: "Geçersiz key." });
  }

  // 404
  yanit(res, 404, { basarili: false, hata: "Servis bulunamadı." });

}).listen(PORT, () => {
  console.log(`robloxgo Servis API'si çalışıyor: http://localhost:${PORT}`);
});
