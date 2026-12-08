# robloxgo

## Arkadaş sistemi

1. Proje dosyalarını GitHub deposuna gönder. `friends` dosyası arkadaş servisinin kaynak manifestidir.
2. Bilgisayarda Node.js 18 veya üstü, Git ve `cloudflared` kurulu olmalı.
3. Proje klasöründe `npm install` ardından `node yayin.js` çalıştır.
4. `yayin.js`, arkadaş servisini 8084 portunda başlatır; Cloudflare tünel adresini `adres-friends.txt` dosyasına yazar ve GitHub'a gönderir.
5. `pc` veya `android` ana menüsünde oturum açan kullanıcı, Arkadaşlar bölümünü açtığında hesabı arkadaş aramasında listelenebilir hale gelir.

Arkadaşlıklar, istekler, bildirimler ve çevrimiçi/oyun durumu sunucudaki `friends-data.json` dosyasında saklanır. Bu dosya `.gitignore` içindedir; GitHub'a gönderilmemelidir.

Oda üzerinden arkadaşına katılma şu an mevcut oda kodu protokolü çalışan Oyun 1 (Zombi) ve Oyun 2 (RP) için bağlandı. Yüklenen pakette PvP sunucu ve istemci dosyalarında önceden bulunan JavaScript sözdizimi hataları nedeniyle Oyun 3'e katılma devre dışı bırakılmıştır.
