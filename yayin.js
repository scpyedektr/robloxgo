// robloxgo - sunucuları ve tünelleri otomatik çalıştırır, adresleri GitHub'a yazar
// Tüm olaylar yayin-log.txt dosyasına yazılır.
const { spawn, execSync } = require("child_process");
const fs = require("fs");
const path = require("path");

const DIR = __dirname;
const LOG = path.join(DIR, "yayin-log.txt");

const OYUNLAR = [
  { etiket: "zombi", dosya: "server.js", port: 8080, adres: "adres.txt" },
  { etiket: "rp", dosya: "rp-sunucu.js", port: 8081, adres: "adres-rp.txt" },
  { etiket: "pvp", dosya: "pvp-sunucu.js", port: 8082, adres: "adres-pvp.txt" },
  { etiket: "korku", dosya: "horror-sunucu.js", port: 8083, adres: "adres-horror.txt" },
  { etiket: "hesap", dosya: "hesap-sunucu.js", port: 8084, adres: "adres-hesap.txt" },
  { etiket: "arkadaşlar", dosya: "friends-sunucu.js", port: 8085, adres: "adres-friends.txt" }
];

function log(...args) {
  const satir = new Date().toLocaleString("tr-TR") + "  " + args.join(" ");
  try { fs.appendFileSync(LOG, satir + "\n"); } catch (_) {}
}

function git(komut) {
  return execSync("git " + komut, {
    cwd: DIR,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    env: Object.assign({}, process.env, { GIT_TERMINAL_PROMPT: "0" })
  });
}

let bekleyen = false;

function githubaYaz() {
  if (!bekleyen) return;
  try {
    git("add " + OYUNLAR.map(o => o.adres).join(" "));
    try {
      git('commit -m "adres guncellendi"');
    } catch (e) {
      // Değişiklik yoksa commit olmaz, sorun değil
    }
    try {
      git("pull --no-rebase --no-edit -X ours");
    } catch (e) {
      log("Pull uyarısı:", String((e && (e.stderr || e.message)) || "").trim());
    }
    git("push");
    bekleyen = false;
    log("GitHub güncellendi.");
  } catch (e) {
    const hata = String((e && (e.stderr || e.message)) || "bilinmeyen hata").trim();
    log("GitHub hatası (1 dk sonra tekrar denenecek):", hata);
  }
}

function adresiGuncelle(oyun, httpsUrl) {
  const wssUrl = httpsUrl.replace("https://", "wss://");
  fs.writeFileSync(path.join(DIR, oyun.adres), wssUrl);
  bekleyen = true;
  log("[" + oyun.etiket + "] Yeni adres:", wssUrl);
  githubaYaz();
}

function sunucuBaslat(oyun) {
  const s = spawn(process.execPath, [oyun.dosya], {
    cwd: DIR,
    env: Object.assign({}, process.env, { PORT: String(oyun.port) }),
    stdio: ["ignore", "pipe", "pipe"]
  });
  s.stdout.on("data", v => log("[" + oyun.etiket + " sunucu]", v.toString().trim()));
  s.stderr.on("data", v => log("[" + oyun.etiket + " sunucu hata]", v.toString().trim()));
  s.on("error", e => log("[" + oyun.etiket + "] sunucu başlatılamadı:", e.message));
  s.on("exit", code => {
    log("[" + oyun.etiket + "] sunucu kapandı (kod " + code + "), 5 sn sonra yeniden açılıyor.");
    setTimeout(() => sunucuBaslat(oyun), 5000);
  });
}

function tunelBaslat(oyun) {
  // Cloudflare'in 429 hatasına takılmamak için tünelleri sırayla açıyoruz
  const t = spawn("cloudflared", ["tunnel", "--url", "http://localhost:" + oyun.port], {
    cwd: DIR,
    stdio: ["ignore", "pipe", "pipe"]
  });
  let adresBulundu = false;

  const oku = veri => {
    const satir = veri.toString();
    if (!adresBulundu) {
      const eslesme = satir.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/);
      if (eslesme) {
        adresBulundu = true;
        adresiGuncelle(oyun, eslesme[0]);
      }
    }
  };
  t.stdout.on("data", oku);
  t.stderr.on("data", oku);

  t.on("error", e => log("[" + oyun.etiket + "] cloudflared başlatılamadı:", e.message));
  t.on("exit", code => {
    log("[" + oyun.etiket + "] tünel kapandı (kod " + code + "), 5 sn sonra yeniden açılıyor.");
    
    // 429 hatası (Rate Limit) yediğimizde hemen tekrar denemek yerine 3 dakika bekliyoruz
    const beklemeSuresi = 180000; // 3 dakika
    setTimeout(() => tunelBaslat(oyun), beklemeSuresi);
  });
}

// Adres dosyaları yoksa oluştur
for (const o of OYUNLAR) {
  const yol = path.join(DIR, o.adres);
  if (!fs.existsSync(yol)) fs.writeFileSync(yol, "");
}

log("=== robloxgo yayın programı başlıyor ===");

// Sunucuları başlat
for (const oyun of OYUNLAR) {
  sunucuBaslat(oyun);
}

// Tünelleri aralarında 5'er saniye bırakarak sırayla başlat (Cloudflare'i boğmamak için)
OYUNLAR.forEach((oyun, index) => {
  setTimeout(() => tunelBaslat(oyun), 2000 + (index * 5000)); 
});

setInterval(githubaYaz, 60000);
