// robloxgo - hesapları bu bilgisayardan yönet
//   node hesap-yonet.js liste
//   node hesap-yonet.js sil <kullanici-adi>
//   node hesap-yonet.js sifre <kullanici-adi> <yeni-sifre>   (şifresini unutana; açık oturumlarını da kapatır)
const crypto = require("crypto");
const o = require("./hesap-ortak");
const [, , komut, ad, yeni] = process.argv;
const d = o.oku();
const id = ad ? o.adAnahtar(ad) : "";

if (komut === "liste") {
  const l = Object.values(d.hesaplar);
  console.log(l.length + " hesap");
  l.forEach(h => console.log(" - " + h.ad + "   (" + h.olusturma.slice(0, 10) + ")"));
} else if (komut === "sil") {
  if (!d.hesaplar[id]) return console.log("Böyle bir hesap yok.");
  const silinen = d.hesaplar[id].ad;
  delete d.hesaplar[id];
  o.yaz(d);
  console.log(silinen + " silindi. Açık oturumu da artık geçersiz.");
} else if (komut === "sifre") {
  if (!d.hesaplar[id]) return console.log("Böyle bir hesap yok.");
  if (!o.sifreGecerli(yeni)) return console.log("Yeni şifre 6-64 karakter olmalı.");
  const h = d.hesaplar[id];
  h.tuz = crypto.randomBytes(16).toString("hex");
  h.hash = o.sifreHashleSenkron(yeni, h.tuz);
  h.surum++;
  o.yaz(d);
  console.log(h.ad + " için şifre değişti. Eski oturumlar kapandı.");
} else {
  console.log("Kullanım:\n  node hesap-yonet.js liste\n  node hesap-yonet.js sil <ad>\n  node hesap-yonet.js sifre <ad> <yeni-sifre>");
}
