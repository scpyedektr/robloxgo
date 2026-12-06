// robloxgo - sunucuyu ve tÃ¼neli otomatik Ã§alÄ±ÅŸtÄ±rÄ±r, adresi GitHub'a yazar
const { spawn, execSync } = require("child_process");
const fs = require("fs");
const path = require("path");

const PORT = 8080;
const DIR = __dirname;

function log(...args) {
  console.log(new Date().toLocaleTimeString("tr-TR"), ...args);
}

function adresiGuncelle(httpsUrl) {
  const wssUrl = httpsUrl.replace("https://", "wss://");
  fs.writeFileSync(path.join(DIR, "adres.txt"), wssUrl);
  log("Yeni adres:", wssUrl);

  const gitOpts = { cwd: DIR, stdio: "ignore", env: Object.assign({}, process.env, { GIT_TERMINAL_PROMPT: "0" }) };
  try {
    execSync("git add adres.txt", gitOpts);
    execSync('git commit -m "adres guncellendi"', gitOpts);
    execSync("git push", gitOpts);
    log("GitHub gÃ¼ncellendi.");
  } catch (e) {
    log("GitHub'a yazÄ±lamadÄ±. GitHub giriÅŸini kontrol et.");
  }
}

function sunucuBaslat() {
  const s = spawn(process.execPath, ["server.js"], { cwd: DIR, stdio: "inherit" });
  s.on("exit", code => {
    log("Sunucu kapandÄ± (kod " + code + "), 5 sn sonra yeniden aÃ§Ä±lÄ±yor.");
    setTimeout(sunucuBaslat, 5000);
  });
}

function tunelBaslat() {
  const t = spawn("cloudflared", ["tunnel", "--url", "http://localhost:" + PORT], { cwd: DIR });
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

  t.on("error", () => log("cloudflared bulunamadÄ±."));
  t.on("exit", () => {
    log("TÃ¼nel kapandÄ±, 5 sn sonra yeniden aÃ§Ä±lÄ±yor.");
    setTimeout(tunelBaslat, 5000);
  });
}

log("robloxgo yayÄ±n programÄ± baÅŸlÄ±yor.");
sunucuBaslat();
setTimeout(tunelBaslat, 1500);