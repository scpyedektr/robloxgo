// robloxgo - sunucuyu ve tÃ¼neli otomatik Ã§alÄ±ÅŸtÄ±rÄ±r, adresi GitHub'a yazar
// TÃ¼m olaylar yayin-log.txt dosyasÄ±na yazÄ±lÄ±r.
const { spawn, execSync } = require("child_process");
const fs = require("fs");
const path = require("path");

const PORT = 8080;
const DIR = __dirname;
const LOG = path.join(DIR, "yayin-log.txt");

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
    git("add adres.txt");
    try {
      git('commit -m "adres guncellendi"');
    } catch (e) {
      // DeÄŸiÅŸiklik yoksa commit olmaz, sorun deÄŸil
    }
    try {
      git("pull --no-rebase --no-edit -X ours");
    } catch (e) {
      log("Pull uyarÄ±sÄ±:", String((e && (e.stderr || e.message)) || "").trim());
    }
    git("push");
    bekleyen = false;
    log("GitHub gÃ¼ncellendi.");
  } catch (e) {
    const hata = String((e && (e.stderr || e.message)) || "bilinmeyen hata").trim();
    log("GitHub hatasÄ± (1 dk sonra tekrar denenecek):", hata);
  }
}

function adresiGuncelle(httpsUrl) {
  const wssUrl = httpsUrl.replace("https://", "wss://");
  fs.writeFileSync(path.join(DIR, "adres.txt"), wssUrl);
  bekleyen = true;
  log("Yeni adres:", wssUrl);
  githubaYaz();
}

function sunucuBaslat() {
  const s = spawn(process.execPath, ["server.js"], { cwd: DIR, stdio: ["ignore", "pipe", "pipe"] });
  s.stdout.on("data", v => log("[sunucu]", v.toString().trim()));
  s.stderr.on("data", v => log("[sunucu hata]", v.toString().trim()));
  s.on("error", e => log("Sunucu baÅŸlatÄ±lamadÄ±:", e.message));
  s.on("exit", code => {
    log("Sunucu kapandÄ± (kod " + code + "), 5 sn sonra yeniden aÃ§Ä±lÄ±yor.");
    setTimeout(sunucuBaslat, 5000);
  });
}

function tunelBaslat() {
  const t = spawn("cloudflared", ["tunnel", "--url", "http://localhost:" + PORT], { cwd: DIR, stdio: ["ignore", "pipe", "pipe"] });
  let adresBulundu = false;
  const oku = veri => {
    const satir = veri.toString();
    if (!adresBulundu) {
      const eslesme = satir.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/);
      if (eslesme) {
        adresBulundu = true;
        adresiGuncelle(eslesme[0]);
      }
    }
  };
  t.stdout.on("data", oku);
  t.stderr.on("data", oku);
  t.on("error", e => log("cloudflared baÅŸlatÄ±lamadÄ±:", e.message));
  t.on("exit", code => {
    log("TÃ¼nel kapandÄ± (kod " + code + "), 5 sn sonra yeniden aÃ§Ä±lÄ±yor.");
    setTimeout(tunelBaslat, 5000);
  });
}

log("=== robloxgo yayÄ±n programÄ± baÅŸlÄ±yor ===");
sunucuBaslat();
setTimeout(tunelBaslat, 1500);
setInterval(githubaYaz, 60000);