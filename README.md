# ChatHub — Mini Discord Klonu

Metin kanalları, gerçek zamanlı mesajlaşma, sesli kanal ve ekran paylaşımı içeren
küçük ölçekli bir sohbet uygulaması. Node.js + Express + Socket.io + WebRTC (mesh) ile yazıldı.

## Özellikler
- Kullanıcı adıyla giriş (hesap sistemi yok, basit tutuldu)
- Birden fazla metin kanalı, gerçek zamanlı mesajlaşma
- Sesli kanal: WebRTC ile katılımcılar arası doğrudan (mesh) ses bağlantısı
- Ekran paylaşımı: sesli kanaldayken ekranını herkese yayınlayabilirsin
- Anlık çevrimiçi kullanıcı listesi

## Sınırlamalar (önemli)
- **Mesh WebRTC** kullanılıyor: her katılımcı diğer herkesle doğrudan bağlanıyor.
  Bu, **4-6 kişiden fazla** aynı sesli kanalda olursa performans düşebilir
  (gerçek Discord, SFU/media server kullanır — bu basit klonda yok).
  Daha büyük ölçek istersen mediasoup/LiveKit gibi bir SFU eklenmesi gerekir.
- Veriler bellekte tutulur: sunucu yeniden başlarsa (Render'ın ücretsiz planında
  uykuya geçip uyanma dahil) tüm mesaj geçmişi silinir. Kalıcı depolama için
  bir veritabanı (Postgres, MongoDB vb.) eklenmesi gerekir.
- Bazı kurumsal/okul ağları WebRTC (UDP) trafiğini engelleyebilir. Böyle
  durumlarda bir TURN sunucusu (ör. Twilio, Metered, coturn) eklenmeli;
  şu an sadece STUN kullanılıyor.
- Render ücretsiz planında WebSocket bağlantıları, sunucu 15 dk hareketsiz
  kalırsa uyur; ilk istek birkaç saniye gecikebilir.

## Yerelde çalıştırma
```bash
npm install
npm start
```
Sonra tarayıcıda `http://localhost:3000` adresini aç. Aynı sesli kanala
katılan farklı sekmelerde (veya farklı cihazlarda) birbirinizi
duyabilir ve ekran paylaşabilirsiniz.

## Render'a deploy etme
1. Bu klasörü bir GitHub reposuna yükle.
2. [render.com](https://render.com) üzerinde **New + → Web Service** seç.
3. GitHub reponu bağla.
4. Ayarlar:
   - **Build Command:** `npm install`
   - **Start Command:** `npm start`
   - **Environment:** Node
5. Deploy tamamlandıktan sonra Render sana `https://senin-servisin.onrender.com`
   gibi bir URL verecek — bu adres herkesle paylaşılabilir, gerçek kullanıcılar
   oradan katılıp mesajlaşabilir, sesli konuşabilir ve ekran paylaşabilir.

### Not: HTTPS zorunlu
Ekran paylaşımı ve mikrofon erişimi (`getDisplayMedia` / `getUserMedia`)
tarayıcılarda yalnızca **HTTPS** (veya localhost) üzerinden çalışır.
Render varsayılan olarak HTTPS sağladığı için ek bir ayar gerekmez.

## Dosya yapısı
```
discord-clone/
├── server.js          # Express + Socket.io sunucusu (mesajlaşma + sinyalleşme)
├── package.json
└── public/
    ├── index.html      # Arayüz
    ├── style.css       # Discord benzeri koyu tema
    └── client.js       # Socket.io istemcisi + WebRTC mesh mantığı
```

## Genişletme fikirleri
- Kalıcı veritabanı (mesaj geçmişi, kullanıcı hesapları)
- Şifreli giriş / OAuth
- SFU (mediasoup, LiveKit) ile büyük gruplarda sesli/görüntülü performans
- Emoji, dosya/gif paylaşımı, mesaj düzenleme-silme
- Rol ve izin sistemi
