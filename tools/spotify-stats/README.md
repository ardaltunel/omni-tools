# Spotify Dinleme İstatistikleri

Omni Tools içinde dinleme kayıtlarını incelemek için kullanılan bir rapor. Varsayılan kaynak ücretsiz ListenBrainz’dir. Spotify bağlantısı ListenBrainz’in sunucusunda çalışır.

## ListenBrainz ile başla

1. Ücretsiz MusicBrainz hesabınla giriş yap ve MetaBrainz profilindeki e-posta adresini doğrula. [ListenBrainz Müzik Hizmetleri](https://listenbrainz.org/settings/music-services/details/) sayfasında Spotify bağlantısını kur.
2. İlk kayıtlar ListenBrainz profilinde göründüğünde Omni Tools’da MusicBrainz kullanıcı adını yaz ve **İstatistikleri getir** düğmesine bas. API anahtarı ve PHP adresi girmek gerekmez.
3. **Tüm zamanlar** veya çok geniş bir tarih aralığı için sorulduğunda [ListenBrainz kullanıcı belirtecini](https://listenbrainz.org/settings/) aracın parola alanına gir. Araç resmi arşivi ListenBrainz’den okur. ZIP veya JSON yüklemek gerekmez. Arşiv hazırlanırken sayfayı kapatabilirsin.

ListenBrainz’e gönderilen dinlemeler [herkese açık ve CC0 lisanslıdır](https://listenbrainz.org/terms-of-service/). Bağlantı öncesindeki dinlemeler, ListenBrainz’de kayıtlıysa veya daha sonra içe aktarılırsa görünür. Aynı dinlemeyi iki kaynaktan göndermek tekrar oluşturabilir.

Uygulama mevcut parça sürelerinden tahmini dakika ve saat hesaplar. Süresi bulunamayan kayıtlar yalnızca dinleme adedine katılır. Açık geçmiş, dönem başına en fazla 10 sayfa ile okunur. Daha büyük dönemlerde araç [resmi arşivi](https://listenbrainz.readthedocs.io/en/latest/users/api/export.html) kullanır. Arşiv için girilen belirteç oturum belleğindedir, Cloudflare Worker üzerinden HTTPS ile yalnızca ListenBrainz’e iletilir ve tarayıcı deposuna yazılmaz.

### ListenBrainz köprüsü

`worker/` klasörü GitHub Pages ile ListenBrainz arasındaki köprüdür. Worker’ı `wrangler deploy --config tools/spotify-stats/worker/wrangler.jsonc` ile dağıt. [ListenBrainz’in istek aralığına ve User-Agent koşuluna](https://listenbrainz.readthedocs.io/en/latest/users/api/index.html#rate-limiting) tek bir Durable Object ile uyulur. Cloudflare ücretsiz planı yeterlidir. Başka bir Worker adresi kullanılırsa `listenbrainz.js` içindeki adresi güncelle.

## İsteğe bağlı Last.fm kurulumu

1. [Last.fm Uygulamalar](https://www.last.fm/settings/applications) sayfasında **Spotify Scrobbling** bağlantısını aç. Dinlemelerinin Last.fm profilinde kaydedildiğini kontrol et. [API hesabı ekranında](https://www.last.fm/api/account/create) Last.fm, API anahtarı oluşturmak ve kullanmak için etkin Pro aboneliği gerektiğini belirtiyor. Spotify bağlantısı bu API erişiminden ayrı çalışır.
2. Hostinginde **PHP 8.1+**, **cURL** ve **PDO SQLite** etkin olsun. Sadece bu aracın [index.php](backend/index.php) ve [service.php](backend/service.php) dosyalarını HTTPS üzerinden ulaşılabilen bir dizine, örneğin `public_html/spotify-stats/` dizinine yükle. Ayrı veritabanı sunucusu, MySQL hesabı ve zamanlanmış görev gerekmiyor.
3. Web kökü **dışında**, PHP kullanıcısının yazabildiği `omni-spotify-stats` klasörünü oluştur. Örneğin `/home/hesap/omni-spotify-stats`. [Örnek ayar dosyasını](backend/config.example.php) oraya `config.php` adıyla kopyala. `lastfm_key`, kendi Last.fm kullanıcı adını içeren `allowed_users` ve en az 20 karakterli rastgele `access_code` değerini ayarla. Farklı bir konum kullanıyorsan mutlak dosya yolunu `OMNI_SPOTIFY_STATS_CONFIG` sunucu değişkenine yaz. Unix hostingde ayar dosyasını yalnızca PHP kullanıcısına okunabilir yap (örneğin `chmod 600`). Bu klasörü Git’e veya `public_html` içine koyma.
4. Omni Tools’da **Sunucu ayarları** bölümüne `https://alanadiniz/spotify-stats/index.php` adresini girip **Bağlantıyı sına**. Sonra Last.fm kullanıcı adını ve ayarladığın erişim kodunu gir. Adresin tüm tarayıcılarda hazır gelmesini istiyorsan araç bölümündeki `data-endpoint` değerine HTTPS uç noktasını yazabilirsin. Bu alana yalnızca URL girilir.

Varsayılan izinli köken `https://ardaltunel.github.io`. Başka bir ön yüz kullanıyorsan `allowed_origins` listesine şema, alan adı ve varsa portu ekle. Yerel test için örnek köken `http://127.0.0.1:8765`. API anahtarı ve erişim kodu konfigürasyon dosyasından alınır. Tarayıcı, erişim kodunu yalnızca oturum belleğinde tutar. “Oturumu kapat” raporu ve kodu tarayıcıdan temizler; Spotify–Last.fm bağlantısı Last.fm’in Uygulamalar sayfasından kapatılır.

## Veri ve kullanım

- Varsayılan çalışma biçimi kişisel ve kodla korumalıdır. [Last.fm API koşullarının §2.7 maddesi](https://www.last.fm/tr/api/tos) herkese açık erişim için yazılı onay ister. Onay ve gerekli veri izinleri alındıktan sonra operatör `public_approved` değerini `true` yapabilir. Last.fm’in onayladığı atıf/rozet yerleşimini uygula. Şartlarda belirtilen eski kaynak sayfası doğrulama sırasında 404 döndüğü için arayüz bağlantılı AudioScrobbler ve Last.fm metin atfı kullanır. Ticari kullanım ayrıca Last.fm iznine tabidir.
- Spotify Web API erişimi, Spotify parolası ve OAuth belirteci kullanılmaz. Kaynak Last.fm’dir. Aynı hesabın Spotify harici servislerden kaydettiği dinlemeler rapora dahil olabilir.
- Sayfalama sabit tarih sınırlarıyla yapılır. Aynı saniye, sanatçı ve şarkı adına sahip yinelenen kayıtlar bir kez sayılır. Şu anda çalan, tarihi olmayan ve aralığın dışındaki kayıtlar hariç tutulur. Filtreler tarayıcının yerel saatini kullanır. İlk dönem, o anın tamamlanmış dakikasına kadar sorgulanır. Daha önce kaydedilmemiş veri tamamlanmaz.
- Süre, Last.fm’deki şarkı uzunluğu × kayıt sayısı toplamıdır. Gerçekte dinlenen saniyeler, atlamalar ve kısmi oynatmalar ölçülemez. Süresi bulunamayan ve sorgusu henüz tamamlanmamış kayıtlar ayrı gösterilir. İlk uzun arşiv sorgusunda süreler, en sık dinlenenlerden başlayarak kademeli gelir.
- `backend/` yalnızca izin verilen API yöntemlerine çıkar. Önbellek HTTP saklama başlıklarına uyar, dış web kökünde 32 MiB’lik bir SQLite dosyası kullanır, süreleri ayrı saklar ve dolunca eski girdileri çıkarır. İstekler sunucu genelinde sıralanır ve `Retry-After` korunur. Rapor ilerlemesi oturum içinde kaldığı yerden denenebilir. SQLite dosyası arşivin tamamının kalıcı kopyası değildir. Önbelleği temizlemek için endpoint kullanılmıyorken `spotify-stats.sqlite` dosyasını kaldırabilirsin. Yetkiyi kaldırmak için kullanıcıyı izin listesinden çıkar veya erişim kodunu değiştir.
- Albüm kapağı veya sanatçı görseli Last.fm’den gelirse kullanılır. Sanatçı görseli bulunmadığında varsa ilişkili albüm kapağı, o da yoksa baş harf görünür.

## Test

```sh
node --test tools/spotify-stats/core.test.js tools/spotify-stats/client.test.js scripts/catalog.test.cjs
php tools/spotify-stats/backend.test.php
node scripts/generate-catalog.cjs --check
```

PHP testinde Last.fm cevapları enjekte edilir. Canlı sorguyu kendi anahtarını ayarladıktan sonra arayüzden doğrulayabilirsin.
