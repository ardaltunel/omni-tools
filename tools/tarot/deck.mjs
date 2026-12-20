// Each pair is a distinct upright/reversed reading, written as a complete clause.
const major = `Deli|yeni bir yola merakla adım atmak sana iyi gelebilir|heyecan uğruna gözden kaçan bir riski hesaba katmalısın
Büyücü|elindeki araçlar ilk adım için yeterli|verilen sözlerle yapılanlar arasındaki farkı sorgulaman gerekebilir
Başrahibe|henüz söze dökemediğin bir sezgi sana yön gösteriyor|sessizliği kendi varsayımlarınla dolduruyor olabilirsin
İmparatoriçe|düzenli ilgi gösterdiğin bir şey gelişmeye hazır|başkalarına ayırdığın özen kendine ayırdığın payı azaltıyor
İmparator|açık sınırlar güvenli bir alan yaratabilir|her ayrıntıyı denetleme isteği esnekliğini kısıtlıyor
Aziz|deneyimine güvendiğin birinin bakışı ufkunu açabilir|sana öğretilen bir kuralı yeniden tartma zamanı geliyor
Âşıklar|değerlerinle uyumlu bir seçim yakınlığı güçlendirebilir|uyumu korumak uğruna kendi isteğini bastırıyor olabilirsin
Savaş Arabası|farklı isteklerini tek hedefte toplayabilirsin|hızlanmadan önce yönünü yeniden belirlemen gerekiyor
Güç|sakin bir cesaret sert bir engeli yumuşatabilir|yorgunluğunu güçsüzlük sanıyor olabilirsin
Ermiş|yalnız düşünmek kendi sesini duymanı sağlayabilir|fazla içine kapanmak yardım almanı zorlaştırıyor
Kader Çarkı|değişen koşullar beklenmedik bir seçenek sunabilir|tekrar eden bir döngüde kendi payını görmen gerekebilir
Adalet|somut kanıtlara dönmek dengeli bir karar getirebilir|çifte standart hissi güvenini zedeliyor olabilir
Asılan Adam|bir süre beklemek farklı bir açı görmeni sağlayabilir|karşılıksız bir fedakârlığı sürdürmek seni yoruyor
Ölüm|bir dönemin kapanması yenisine yer açabilir|alıştığın bir düzeni bırakmakta zorlanıyor olabilirsin
Denge|iki farklı ihtiyacı küçük ayarlamalarla uzlaştırabilirsin|bir uçtan diğerine savrulmak ritmini bozuyor
Şeytan|kısa süreli bir haz seçim alanını daraltıyor olabilir|seni bağlayan bir alışkanlıktan sıyrılmaya başlıyorsun
Kule|sarsılan bir beklenti daha sağlam bir temel kurmanı sağlayabilir|ertelemen bir değişim ihtiyacını ortadan kaldırmıyor
Yıldız|küçük bir iyileşme umudunu tazeleyebilir|uzak hedefe odaklanınca küçük ilerlemeleri kaçırıyorsun
Ay|belirsizliği kabul etmek korkularını tanımana yardım edebilir|bulanık bir konuda gerçekler yavaşça seçiliyor
Güneş|açık davranmak sevincini paylaşmana alan açıyor|her şeyin kusursuz olmasını beklemek sevincini gölgeliyor
Mahkeme|eski bir kararını bugünkü bilginle yeniden değerlendirebilirsin|kendini yargılamak yeni bir şansa kapını kapatıyor
Dünya|tamamlanan bir süreç emeğinin bütününü görmeni sağlayabilir|yarım kalmış küçük bir iş kapanışı geciktiriyor`;

const suits = [
[`Değnek`, `bir kıvılcım yeni bir girişime dönüşebilir|ilhamın var ama başlamak için alan açman gerekiyor
önünde iki yol var ve uzun vadeyi düşünmek işini kolaylaştırabilir|bilmediğin bir yola çıkma endişesi seni tutuyor
ufkunu genişletmek için çevrenden destek alabilirsin|geciken bir yanıt alternatif plan gerektiriyor
küçük bir başarıyı birlikte kutlamak bağları güçlendirebilir|ait hissetmediğin bir ortamda rol yapıyor olabilirsin
fikir ayrılıkları yaratıcı çözümlere yol açabilir|tartışmadan kaçınmak ihtiyacını görünmez kılıyor
emeğinin görünür olması güvenini artırabilir|alkış beklentisi kendi ölçütlerini unutturuyor
inandığın bir fikri savunma zamanı geliyor|her eleştiriyi savuşturmak sana ağır geliyor
peş peşe haberler süreci hızlandırabilir|aceleyle gönderilen mesajlar karışıklık yaratabilir
son bir engeli aşacak deneyime sahipsin|sürekli tetikte olmak dinlenmeni engelliyor
fazla sorumluluk taşıyor olabilirsin|yükü paylaşmayı öğrenmen seni rahatlatabilir
yeni bir merakı denemek enerjini yükseltebilir|hevesin birden çok yöne dağılıyor
cesur bir hamle süreci canlandırabilir|sabırsızlık başladığın işi yarım bırakmana yol açabilir
sıcak ve kendinden emin tavrın çevreni harekete geçirebilir|başkalarıyla kıyaslama özgüvenini gölgeliyor
yön gösterecek bir vizyon geliştirebilirsin|güçlü bir beklenti başkasına baskı gibi gelebilir`],
[`Kupa`, `yeni bir duyguyu kabul etmeye hazırsın|içinde tuttuklarını ifade etmekte zorlanabilirsin
karşılıklı anlayış yeni bir ortaklık doğurabilir|beklentiler arasındaki fark konuşulmayı bekliyor
dostlarının desteği sana neşe katabilir|kalabalığın etkisi kendi kararını duymanı zorlaştırıyor
biraz durmak gerçekten ne istediğini gösterebilir|önceden fark etmediğin bir teklife ısınıyorsun
bir kaybın gölgesinde kalan değerleri fark edebilirsin|bir kırgınlığı geride bırakmaya başlıyorsun
eski bir anı bugünkü ihtiyacını aydınlatabilir|geçmişi idealize etmek bugünü zorlaştırıyor
birden fazla olasılık hayal gücünü besliyor|seçenekleri eleyince önceliğin netleşebilir
doyum vermeyen bir durumdan uzaklaşma ihtiyacı doğuyor|yalnız kalma kaygısı seni olduğun yerde tutuyor
içten bir dileğinin karşılığını görebilirsin|istediğini elde etmek beklediğin hissi vermeyebilir
paylaşılan bir mutluluk aidiyet duygunu besleyebilir|herkesin mutlu görünmesi adına bir sorunu gizliyor olabilirsin
nazik bir mesaj yeni bir kapı açabilir|alınganlık bir mesajın anlamını değiştirebilir
duygularını zarif bir jestle gösterebilirsin|güzel bir vaadi gerçekçi gözle tartman gerekebilir
duyarlı bir yaklaşım söylenmeyeni anlamana yardım ediyor|başkasının duygularını üstleniyor olabilirsin
yoğun bir duyguyu sakinlikle yönetebilirsin|sakin görünme çabası gerçek hissini örtüyor`],
[`Kılıç`, `doğru soru sis perdesini aralayabilir|eksik bilgi kesin bir yargıya dönüşebilir
iki seçenek arasında tarafsız kalmaya çalışıyorsun|ertelediğin karar artık dikkatini istiyor
acı veren bir gerçeği kabul etmek iyileşmeyi başlatabilir|kırgınlığını anlatmak yükünü hafifletebilir
sessiz bir mola zihnini tazeleyebilir|dinlenmeden dönmek aynı yorgunluğu getirebilir
haklı çıkmanın bedelini tartmak isteyebilirsin|barışmak için bir adım atmaya hazırsın
gergin bir dönemden daha sakin bir düzene geçebilirsin|eski bir tartışma peşinden geliyor olabilir
her planı hemen açıklamamak sana alan kazandırabilir|saklı kalan bir ayrıntıyı açıklığa kavuşturabilirsin
kendine koyduğun bir sınırı fark edebilirsin|çıkışsız sandığın yerde bir yol beliriyor
zihninde büyüyen kaygı uykunu kaçırıyor olabilir|endişeni paylaşmak onu yönetmeni kolaylaştırabilir
yorucu bir mücadelenin sonuna yaklaşıyorsun|ağır bir deneyimin ardından yeniden toparlanıyorsun
merakın önemli bir ayrıntıyı yakalayabilir|duyduğun bir bilgiyi doğrulamadan aktarma riski var
kararlı bir konuşma tıkanıklığı çözebilir|hızlı bir tepki dinlemeni engelliyor
net bir sınır koymak sana açıklık kazandırabilir|keskin ifadeler niyetinin önüne geçebilir
ölçülü ve mantıklı bir karar yol gösterebilir|tek doğruya bağlı kalmak farklı görüşleri dışarıda bırakıyor`],
[`Tılsım`, `somut bir fırsat küçük bir başlangıç sunuyor|koşulları netleşmemiş bir teklif aceleye gelmemeli
iki sorumluluk arasında esnek bir düzen kurabilirsin|çok iş üstlenmek dengeni bozabilir
farklı becerileri bir araya getirmek kaliteyi artırabilir|görevlerin belirsizliği ortak emeği zorluyor
birikimini korumak sana güven verebilir|kaybetme kaygısı paylaşmanı zorlaştırıyor
zor bir dönemde destek istemeye ihtiyaç duyabilirsin|ulaşabileceğin kaynaklar yeniden görünür oluyor
karşılıklı yardımlaşma dengeni güçlendirebilir|verdiğinle aldığın arasında belirgin bir fark olabilir
emeğinin sonucunu görmek için sabır gerekebilir|sonuç alamadığın bir yöntemi gözden geçirebilirsin
düzenli tekrar becerini derinleştirebilir|ayrıntılara takılmak bütünü görmeni engelliyor
kendi emeğinle kazandığın özgürlük sana iyi gelebilir|başarı uğruna kişisel alanını daraltıyor olabilirsin
kalıcı bir düzen kurma isteğin güçleniyor|aileden gelen beklentiler kendi planınla çatışabilir
yeni bir beceri için pratik bir fırsat bulabilirsin|plan yapmak uygulamanın önüne geçmiş olabilir
küçük ama istikrarlı adımlar ilerleme getirebilir|alışkanlıkların değişime yer bırakmıyor
gündelik ihtiyaçlara özen göstermek huzur getirebilir|herkese yetişme çabası seni tüketiyor
uzun vadeli düşünmen güvenli bir temel sağlayabilir|maddi ölçütler başka değerleri gölgeliyor olabilir`]
];

const ranks = "Ası İkilisi Üçlüsü Dörtlüsü Beşlisi Altılısı Yedilisi Sekizlisi Dokuzlusu Onlusu Prensi Şövalyesi Kraliçesi Kralı".split(" ");
export const deck = major.split("\n").map(line => line.split("|"));
for (const [name, lines] of suits) {
    lines.split("\n").forEach((line,i) => deck.push([name+" "+ranks[i], ...line.split("|")]));
}

export function shuffle() {
    const ids = deck.map((_,i) => i);
    for (let i=ids.length-1; i>0; i--) {
        const j = Math.floor(Math.random()*(i+1));
        [ids[i],ids[j]] = [ids[j],ids[i]];
    }
    return ids.map(id=>({id, reversed: Math.random()<.5}));
}
