# Bebek Takip — proje notları (Claude için)

Ailenin bebek bezi, beslenme ve diğer olayları (ilaç, ateş) kaydettiği, doktora rapor çıkardığı bir PWA.
Yaklaşık 7 aile üyesi aynı anda kullanır. Arayüz ve tüm metinler **Türkçe**.

## Kullanıcı hakkında
- Kemal: Python geliştiricisi, Rust öğreniyor, güç sistemleri alanında çalışıyor. Teknik açıklamayı anlar ama
  konsol adımlarını (Firebase / Google Cloud / GitHub ayarları) **adım adım, menü adlarıyla** ister.
- Kullanıcıyla **Türkçe** konuş. Kod yorumları ve commit mesajları da Türkçe.
- Gizliliğe önem veriyor: **depo herkese açık**. Depoya asla e-posta, kişi listesi, anahtar veya Sheets/Drive kimliği koyma.
- Az da olsa ücret çıkmasını kabul ediyor (Firebase Blaze), ama gereksiz maliyetten kaçın; bütçe uyarısı istemedi.

## Mimari (Kasım 2026'dan beri)
- **Ön yüz:** GitHub Pages — https://kemalparlaktuna.github.io/bebek-takip/ (main dalı kökü, statik dosyalar).
  - `index.html`: tüm arayüz ve uygulama mantığı (tek dosya, klasik `<script>` IIFE).
  - `config.js`: `window.APP_CONFIG` = Google OAuth `CLIENT_ID`, `FIREBASE` web ayarları, `FIREBASE_VAPID_KEY` (hepsi herkese açık değerler).
  - `firebase-app.js`: **derlenmiş** dosya, elle düzenleme. Kaynağı `src/backend.js` → `npm run build:client`.
  - `sw.js`: servis çalışanı (ağ öncelikli önbellek + push bildirimleri). **Ön yüzü her değiştirdiğinde `CACHE` sürümünü artır** (`bebek-takip-vNN`).
  - `beta/`: eski beta adresi, ana adrese yönlendirir; dokunma.
- **Veritabanı:** Firebase projesi `bebek-takip-bildirim` (proje no 807179326328), Firestore `europe-west3`, Blaze planı.
  - `records/{id}`: kayıtlar (tarihler ms sayı, boş alanlar `''`, beslenme kalemleri `items` dizisi).
  - `photos/{id}`: bez fotoğrafı (küçültülmüş data URL, <1 MB). Kayıtta `hasPhoto: true`.
  - `allowed/{normEmail}`: izinli hesaplar `{name}` — sadece sunucu yazar (`APP_CONFIG`'den).
  - `notify/{normEmail}`: kişisel bildirim ayarları; `devices/{tokenHash}`: bildirim alan cihazlar.
  - `meta/migration`: taşıma bilgisi; `cutover: true` olmadan Sheets yedeği çalışmaz.
- **Giriş:** Google Identity Services (eski GCP projesi `bebek-takip-514718`'deki OAuth istemcisi) → ID belgesi →
  Firebase Auth `signInWithCredential`. OAuth istemcisi Firebase Auth'ta "harici istemci kimliği" olarak izinli.
  Chrome/Android'de FedCM açık (`use_fedcm_for_button`). Firefox PWA'da Google açılır penceresi takılabiliyor; Chrome önerildi.
- **Güvenlik kuralları:** `firestore.rules` — yalnızca `allowed` listesindeki doğrulanmış Google hesapları okur/yazar.
  `normEmail` (Gmail'de nokta ve +etiket yok sayılır) kurallarda, `functions/logic.js`'te ve istemcide aynı olmalı.
- **Sunucu (Cloud Functions v2, Node 22, europe-west3)** — `functions/index.js`:
  - `notifyCron`: 5 dk'da bir; beslenme hatırlatması (plan saatinden X dk önce). Her izinli kişi için `inbox/{id}` ({email,title,body,at})
    yazar (zil listesi; okununca istemci siler, 7 günden eskiyi sunucu siler), cihazı varsa telefona da gönderir.
  - `sheetsBackup`: her gece 03:30 Firestore → Google Sheets ("Veri" ve "Beslenme Kalemleri" sayfaları birebir üzerine yazılır).
  - `adminImport`, `adminBackupNow`, `adminSyncAllowed`: yönetici işlemleri (arayüzde `?admin=1` ile Bildirimler sayfasında görünür).
    `adminImport` geçişten (`cutover`) sonra reddeder: Sheets artık sadece yedek, içe aktarmak veriyi geri alırdı.
  - Ayarlar `process.env.APP_CONFIG` (JSON: `allowed`, `admin`, `spreadsheetId`, `photoFolderId`) — GitHub gizli bilgisinden gelir.
  - Sheets/Drive erişimi fonksiyonların hizmet hesabıyla: `807179326328-compute@developer.gserviceaccount.com` (dosya ona paylaşıldı).
- **Ortak mantık:** `functions/logic.js` — hem istemci (`src/backend.js` içine paketlenir) hem sunucu kullanır:
  kayıt doğrulama (`buildRecord`), durum kartı ve 15 dk meme kuralı (`computeStatus`), doktor raporu (`buildReport`),
  bildirim kararları (`decideNotifications`), Sheets satır dönüşümü. Saat dilimi sabit UTC+3 (İstanbul, yaz saati yok).
- **İstemci veri katmanı:** `src/backend.js` eski Apps Script işlem adlarını ve cevap biçimlerini taklit eder
  (`getBootstrap`, `getRecordsPage`, `saveRecord`, `updateRecord`, `deleteRecord`, `getPhoto`, `getReport`, `getNotify`, …).
  `index.html` bunları `runApi().withSuccessHandler(..).işlem(..)` ile çağırır. Canlı güncelleme: `onStatus`, `onRecordsChanged`, `watchLock`.

## Yükleme (deploy)
- **Ön yüz:** main'e push → GitHub Pages birkaç dakikada yayınlar.
- **Sunucu:** `functions/**`, `firestore.rules`, `firestore.indexes.json`, `firebase.json` veya workflow değişip main'e
  push edilince `.github/workflows/firebase-deploy.yml` otomatik yükler (önce `functions/test/logic.test.js` çalışır).
  - Gizli bilgiler (GitHub Actions secrets): `FIREBASE_SA` (yükleme hesabı JSON anahtarı), `APP_CONFIG`.
  - Yükleme hesabı `github-deploy@bebek-takip-514718.iam.gserviceaccount.com` **başka projede**; bu yüzden workflow'da
    `GOOGLE_CLOUD_QUOTA_PROJECT=bebek-takip-bildirim` ve `project_id` ayarlı. Rolleri: Editor, Cloud Functions Admin,
    Cloud Run Admin, Service Account User, Firebase Admin (bebek-takip-bildirim projesinde).
  - Çalışma durumunu `gh run list -R KemalParlaktuna/bebek-takip` / `gh run view <id> --log` ile izle.
  - Aynı anda çok fonksiyon derlenirken Cloud Build bazen "unexpected error" veriyor; yeniden çalıştırmak çözüyor.
- Yerelde Firestore emülatörü yoksa (ör. ağ kısıtlı ortam) güvenlik kurallarını gerçek projede dene.

## Komutlar
```bash
npm install                      # kökte: esbuild + firebase (istemci paketi için)
npm run build:client             # src/backend.js + functions/logic.js -> firebase-app.js
npm test                         # functions/test/logic.test.js
# Kural testi (Java 21 gerekir; PR'da .github/workflows/rules-test.yml çalıştırır):
npx firebase-tools@15 emulators:exec --only firestore --project demo-bebek "node functions/test/rules.test.js"
(cd functions && npm install)    # sunucu bağımlılıkları
```
Arayüzü denemek için gerçek Firebase yerine sahte bir `firebase-app.js` (aynı dışa aktarımlar, localStorage'da veri)
yazıp Playwright ile `index.html`'i açmak iyi çalıştı.

## Özellikler (unutulmasın)
- Gezinme (Aralık 2026, Fireball Antrenman tasarımı): alt menü Ana sayfa / Geçmiş / (+ ortada, öne taşan) / Rapor / İlaçlar, simge altında kısa adla;
  sağ üstte zil (okunmamış bildirimler, rozetli; dokununca okunur/silinir, "Hepsini okundu say") ve dişli (bu cihazda bildirim,
  beslenme hatırlatma süresi, tema açık/koyu/cihaz, çıkış, `?admin=1` ile yönetici). Ana sekmelerde mavi kapak:
  ana sayfada sonraki beslenme saati, kalan süre ve sıradaki meme (`renderNextFeed`; plan yoksa sıradaki meme, sayaç sürerken emzirilen meme),
  sol üstteki fotoğrafa dokununca Profil (emzirme Sol/Sağ toplamları: bugün, son 7 gün — sadece annenin profilinde, ilk adı "Ekin" ile eşlenir). Sekmeler arası kaydırma yok.
- Renkler: yazı en az 4,5:1 kontrast, düğmeler en az 44 piksel yüksek. Dolu mavi düğmede `--primary-bg`, mavi yazı/çizgide `--primary` kullan
  (koyu temada ikisi farklı). Kapak rengi `--hero1/2`, koyu temada koyu lacivert.
- + menüsü olay tipleri: Beslenme, Bez, İlaç, Kusma, Ateş, Doktor ziyareti, Diğer. Sunucuda Beslenme/Bez kendi türü; diğerleri
  `type: 'Diğer'` + `event` ('İlaç/damla verildi', 'Kusma', 'Ateş ölçüldü', 'Doktor ziyareti', 'Diğer: …'); `logic.js` `kindOf()` eşler.
- Formu dolduran seçilmez: giriş yapan kişinin `allowed` listesindeki adı.
- Bez (Ocak 2027): aile artık her bezi değil, yalnızca beklenmedik olanları kaydediyor. Formda Çiş / Kaka (en az biri zorunlu);
  yıldız, fotoğraf, not isteğe bağlı. Krem bezde sorulmuyor, İlaç olarak kaydedilir (eski kayıtlarda `cream` durur). "Kuru" artık sorulmuyor (eski kayıtlar durur). Bu yüzden
  raporda günlük ortalama yerine toplam ve açıklama (`SPARSE_DIAPERS_FROM`), ana sayfa şeridinde bez satırı yalnızca kayıt varsa görünür.
  Geçmiş'te ★ düğmesi yıldızlıları tek dokunuşla süzer.
  Kaka rengi/miktarı/kıvamı ve pişik artık sorulmuyor
  (eski kayıtlarda duruyor, düzenlemede korunur). `starred` her kayıtta olabilir; detay penceresinden yıldızlanır (`setStar`).
- Doktor ziyareti: sadece tarih sorulur (kayıt 00:00'a yazılır, listede/raporda saat gösterilmez).
- Kusma: Az / Orta / Fışkırır (`vomit`); fışkırır raporda uyarı. Beslenmede gaz ve gelme sorulmuyor.
- 15 dk meme kuralı: aynı tarafta toplam <15 dk ise sonraki emzirme o memeyle başlar, kalan süre gösterilir.
- Gece yarısı: saat seçilince gün kendiliğinden bulunur (00:10'da 23:55 = dün, formda "🌙 Dün …" notu); elle seçilen tarih korunur.
  Beslenmenin günü `state.feedDate`'te (ilk kalem) tutulur, taslakta da saklanır. Düzenlemede `editDay()`.
- Beslenme formu tek sayfa (ayrı pencere yok): kalem girişi (`state.ed`, `renderEditor`), sonraki beslenme planı (`state.planMin`, 0 = plan yok) ve not.
  "▶ Sol şimdi başladı" kalemi `running: true` ile hemen taslağa yazar; süre saatten hesaplanır, "Bıraktı" / öbür memeye geç / "Bitir ve kaydet" durdurur.
  "Ara ver" / "Devam et" aynı kalemi sürdürür (`pausedAt`, `pausedMs`, sadece taslakta); ara süreye ve 30 dk sınırına sayılmaz.
  Ana sayfada sayaç kartı görünür (sadece bu telefonda). 30 dk'yı aşarsa bitirirken süre sorulur (geçen süre hazır, 120 dk üstünde boş); "Daha önce bıraktı" ile her an düzeltilir. "Yanlış başladı, sil" (ana sayfada da) sadece süren kalemi siler. Süre ve ml boş gelir: ölçülmemiş değer kaydedilmez.
- Düzenleme, yeni kayıt formunu dolu açar (`startEdit`, `fillForm`, `saveEdit`; `state.edit`). O sırada yarım kalan kayıtlar ve süren emzirme
  `edit.draft`'ta bekler, çıkınca geri konur. Formda sorulmayan eski alanlar (krem, pişik, kaka rengi, gaz…) kayıttan korunur. Tür değiştirilemez.
- İlaç planı: gerektiğinde / günde X kez / X günde 1 / X bezde 1; sayı, başlangıç günü ve saat kullanıcıdan.
  Bezle takip edilenler (ör. pişik kremi) ana sayfada ayrı şeritte "son verilişten beri X bez".
  Saatli dozda kayıt, doz aralığının en fazla dörtte biri kadar erkense o doza, değilse önceki doza (geç veriliş) sayılır.
- Kaydet'te `checkRecord` (logic.js `buildRecord`) sunucu kurallarını önceden dener; yine de gönderilemeyen kayıt "Düzelt" ile formda açılır.
- Elle seçilen saat kendi türünün taslağında kalır (`draftTimes`), başka kayda geçmez.
- Geçmiş günlere ayrılır (`dayTitle`, `daySummary`); başlık kaydırırken üstte kalır, kartta yalnızca saat var. Başlıkta beslenme sayısı var (bez yok: seyrek kaydediliyor);
  süzgeç varken ve sayfa sınırında bölünen günde yazılmaz.
- Geçmiş canlı yenilenince kaydırma korunur; sadece sayfa/filtre/sıralama değişince başa döner (`loadHistory(true)`).
- Ana sayfa: Son Beslenme kutusu (son bez kutusu yok: bezler seyrek kaydediliyor); "Bugün" şeridi (`renderDayStrip`, veri `computeStatus().today`) 24 saatte beslenme, kaka, çiş.
  İlaçta "Verdim" o anki saatle hemen kaydeder (`giveMed`), 8 sn "Geri al" görünür (`undoRecord`); kuyruktaki verişler de verilmiş sayılır.
- Bildirim: sadece beslenme hatırlatması (bez bildirimi kaldırıldı).
- Telefonda sayı girişi uygulamanın kendi tuş takımıyla (sistem klavyesi açılmaz); tarih GG/AA/YYYY.
- Yarım kalan form taslağı telefonda saklanır (12 saat, `bebek_taslak_v2`); kayıt gönderimi kuyrukla arka planda (internetsiz de çalışır).
- Android geri tuşu açık pencereyi kapatır, sekmeler arasında geri gider.
- Geçmiş: Filtre (olay tipi + içerik: bezde çiş/kaka/kuru/fotoğraflı/eski kaka rengi, ilaç adı, ateş ≥38, kusma miktarı, yıldızlı;
  isteğe bağlı tarih aralığı) ve Sıralama düğmeleri. İçerik süzgecinde o tür/aralıktaki kayıtların hepsi okunup istemcide sayfalanır; tarih seçilmezse son 90 gün.
- Doktor raporu: varsayılan aralık son doktor ziyaretinden bugüne (yoksa son 7 gün). Özet kutuları: bez, ıslak, kirli, beslenme
  (ortalama beslenme aralığı kaldırıldı). Günlük tablo, 24 saatlik haftalık zaman çizelgesi (renk girilmemiş kaka kahverengi daire):
  telefonda ekrana sığan dar çizim, geniş ekranda ve yazdırmada geniş çizim (`timelineSvg(.., phone)`). 2027'den beri bez kaydı olmayan günde bez satırları çizilmez.
- "Şu an beslenme giriliyor" kilidi Aralık 2026'da kaldırıldı (beslenmeyi tek kişi giriyor).
- Firebase Hosting + kendi alan adına taşıma konuşuldu, sonraya bırakıldı.

## Geçmiş
- Önce Google Apps Script + Sheets ile çalışıyordu (kod sadece Kemal'de, depoda yok). 16 Kasım 2026'da Firestore'a geçildi;
  Apps Script devre dışı bırakılıyor. Google Sheets artık yalnızca gece yedeği.
