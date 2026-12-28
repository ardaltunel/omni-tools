# Spoyify İstatistik

1. Ücretsiz MusicBrainz hesabınla giriş yap ve MetaBrainz profilindeki e-posta adresini doğrula. [ListenBrainz Müzik Hizmetleri](https://listenbrainz.org/settings/music-services/details/) sayfasında Spotify bağlantısını kur.
2. İlk kayıtlar ListenBrainz profilinde göründüğünde Omni Tools’da MusicBrainz kullanıcı adını yaz ve **İstatistikleri gör** düğmesine bas.

Yalnızca herkese açık ListenBrainz verileri kullanılır. Spotify dışındaki bağlı servisler de rapora dahildir. İlk görünüm son 30 günü kapsar. Uzun aralıklar için de kullanıcı adı yeterlidir. Kayıtlar binerli sayfalar halinde istenir.

Tarayıcı, worker klasöründeki /api/listenbrainz rotasına lb-profile ve lb-listens istekleri gönderir. Yerel geliştirmede Worker adresi http://127.0.0.1:8787 olarak ayarlanmıştır. Eski PHP ve arşiv istemcileri uygulamada yüklenmez.

Testler için proje kökünde `node --test tools/spotify-stats/*.test.js` çalıştır.
