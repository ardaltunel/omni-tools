import {deck} from "./deck.mjs";

// Each pair follows the deck order. First letter upright, second reversed.
// A: action, B: connection, C: clarity, D: delay, E: ending, F: friction, G: steady progress.
const pairs = [
    "AF AF DD GF BF CD BF AD GD DF AD CF DF ED GF FC EF GD DC BD CD GD",
    "AD CD BD BF CF GD CF AF GF FB AD AF BF AF",
    "BD BF BF DA EB CD DC EF GF BF BF BF BF BF",
    "CD DC EB DF FB GF DC DC FB EC CD AF CF CF",
    "AD GF BF GF FB BF DC GD GF GF AD GD BF GF"
].join(" ").split(" ");

const threads = {
    A:["bir an önce harekete geçme isteğin", "küçük bir adım atmak", "yeni bir başlangıç için fırsat doğabilir"],
    B:["karşılık görme ihtiyacın", "güvendiğin biriyle konuşmak", "destek aldığında önündeki engelleri daha kolay aşabilirsin"],
    C:["cevapsız kalan bir soru", "bildiklerinle tahminlerini ayırmak", "eksik bir bilgi ortaya çıkınca kararın kolaylaşabilir"],
    D:["uzun süren belirsizlik", "kendine biraz zaman tanımak", "cevabın gelmesi umduğundan uzun sürebilir"],
    E:["geride bırakmakta zorlandığın bir deneyim", "seni yoran bir alışkanlığı bırakmak", "eski düzeni sürdürmektense yeni bir yol seçebilirsin"],
    F:["daha önce yaşadığın bir hayal kırıklığı", "seni rahatsız eden noktayı açıkça söylemek", "aynı sorun yeniden karşına çıkabilir"],
    G:["emek verdiğin bir şeyi koruma isteğin", "küçük ama düzenli adımlar atmak", "çabanın karşılığını yavaş yavaş görmeye başlayabilirsin"]
};

// Per question: promising, mixed and difficult outlook, followed by one practical step.
const answers = {
    reunion:[
        "Barışma ihtimali var. Özellikle ikiniz de konuşmaya hazırsanız yeniden yakınlaşabilirsiniz.",
        "Yeniden konuşmanız mümkün, ama barışmak için aranızdaki asıl sorunun çözülmesi gerekiyor.",
        "Şu an barışmak için acele etmen seni yeniden incitebilir. Biraz mesafe sana iyi gelebilir.",
        "Aynı döngüye girmemek için yeniden denerseniz neyi farklı yapacağınızı konuşun."
    ],
    contact:[
        "Yeniden iletişim kurmanız mümkün. Kısa ve samimi bir konuşma aranızdaki mesafeyi azaltabilir.",
        "Bir mesaj gelebilir, ama ne zaman geleceği belirsiz. Gününü o habere göre planlama.",
        "Şimdilik beklediğin mesajı alacağına güvenerek hareket etme. Üst üste yazmak seni daha çok yorabilir.",
        "Zaten bir mesaj gönderdiysen yanıt vermesi için karşı tarafa zaman tanı."
    ],
    feelings:[
        "Aranızda yakınlaşma ihtimali var. Bunu en iyi, sana düzenli zaman ayırıp ayırmadığından anlayabilirsin.",
        "Sana karşı ne hissettiği henüz net görünmüyor. Birkaç güzel sözden kesin bir sonuç çıkarmak için erken.",
        "Bu bağda beklediğin karşılığı bulmakta zorlanabilirsin. Bütün çaba senden geliyorsa biraz geri çekil.",
        "Bir sonraki buluşmayı planlarken onun da istekli olup olmadığına bak."
    ],
    marriage:[
        "İlişkinizi daha ciddi bir aşamaya taşıma konusunda konuşmak için uygun bir dönem olabilir.",
        "Evlilik ihtimali açık, ama ortak bir plan yapmadan tarih beklemek seni yorabilir.",
        "Şu an evlilik kararı için acele etmemek daha iyi görünüyor.",
        "Birlikte nasıl bir hayat istediğinizi, nerede yaşayacağınızı ve sorumlulukları nasıl paylaşacağınızı konuşun."
    ],
    love:[
        "Aşk hayatında yakınlaşmaya açık bir dönemdesin. Hislerini ifade etmek sana iyi gelebilir.",
        "Aşk hayatında ne istediğini netleştirmen için biraz zamana ihtiyacın var.",
        "Seni yoran bir ilişki biçimini sürdürmek yerine kendi sınırlarını koruman daha iyi olabilir.",
        "Birine yakınlaşırken yanında kendin gibi davranıp davranamadığına dikkat et."
    ],
    change:[
        "Yeni bir işe geçme fikrini araştırmak için iyi bir zaman. İlk adım olarak seçeneklerini çoğaltabilirsin.",
        "İş değişikliği sana iyi gelebilir, ama yeni koşullar netleşmeden karar vermek için erken.",
        "Şu an işini bırakmakta acele etme. Seni zorlayan şeyin yeni yerde de karşına çıkma ihtimali var.",
        "Yeni bir işe geçmeden önce ücret, çalışma saatleri ve görev tanımını yazılı olarak karşılaştır."
    ],
    job:[
        "İş bulma konusunda umut veren bir tablo var. Özellikle doğrudan kuracağın bir bağlantı işe yarayabilir.",
        "İş arayışın biraz zaman alabilir. Tek bir başvurudan haber beklerken diğer fırsatları kaçırma.",
        "Şimdilik istediğin teklifi almakta zorlanabilirsin. Başvuru biçimini değiştirmen faydalı olabilir.",
        "Bugün bir ilan seç ve özgeçmişinin ilk bölümüne o işle ilgili somut bir başarını ekle."
    ],
    career:[
        "İş hayatında ilerlemek için fırsat var. Yaptığın işi görünür kılman sana avantaj sağlayabilir.",
        "İşindeki ilerleme beklediğinden yavaş olabilir. Önce senden ne beklendiğini netleştir.",
        "Şu an daha fazla yük almak ilerlemeni zorlaştırabilir. Önce elindeki en önemli işi tamamla.",
        "Bir sonraki görüşmende yaptığın işi ve elde ettiğin sonucu tek bir örnekle anlat."
    ],
    study:[
        "Hazırlığını sürdürürsen sınavda istediğin sonuca yaklaşabilirsin.",
        "Sonuç henüz belirsiz. Kalan zamanı nasıl kullanacağın önemli.",
        "Mevcut çalışma yöntemin istediğin sonuç için yetersiz kalabilir. Önce en çok zorlandığın konuyu belirle.",
        "Kısa bir tekrarla başla, ardından aynı konudan birkaç soruyu süre tutarak çöz."
    ],
    money:[
        "Maddi açıdan rahatlamak için küçük bir fırsat doğabilir. Planını kesinleşmiş gelirine göre yap.",
        "Maddi durumunun toparlanması zaman alabilir. Beklediğin parayı gelmeden harcamamaya çalış.",
        "Şu an ek bir maddi yük almak seni zorlayabilir. Önceliğin zorunlu giderlerin olsun.",
        "Bu ayın gelirini ve kesin ödemelerini yan yana yazıp elinde kalacak tutarı hesapla."
    ],
    move:[
        "Taşınma fikrini somutlaştırmak için uygun bir dönem olabilir.",
        "Yer değişikliği iyi gelebilir, ama karar vermeden önce yeni düzenin ayrıntılarını görmen gerekiyor.",
        "Taşınmayı hemen gerçekleştirmek yerine biraz daha hazırlık yapmak sana iyi gelebilir.",
        "Yeni yerde sıradan bir gününün nasıl geçeceğini, ulaşım süresini ve aylık masrafını hesapla."
    ],
    general:[
        "Aklındaki konuda küçük bir adım atmak için uygun bir dönemdesin.",
        "Şu an kesin karar vermek için erken. Önce seni kararsız bırakan noktayı netleştir.",
        "Şimdilik kendini zorlamaman daha iyi olabilir. Seni yoran şeyi çözmeden aynı yolu tekrar deneme.",
        "Bugün kontrol edebildiğin tek bir şeyi seç ve oradan başla."
    ]
};

const questions=[
    [/iş değiş|istifa|işten|yeni (bir )?iş(?! bul)|işimi bırak|iş teklif/,"change"],
    [/iş bul|işe gir|işe alın|mülakat|iş başvuru/,"job"],
    [/barış|eski sevg|geri dön|geri gel|tekrar bir araya|yeniden bir araya/,"reunion"],
    [/evlen|evlilik|nikah|nişanlan/,"marriage"],
    [/sınav|okul|üniversite|ders/,"study"],
    [/para|borç|maddi|bütçe|gelirim|maaş|kazanç/,"money"],
    [/taşın|şehir|yurt dış|yurtdış|yeni ev/,"move"],
    [/terfi|kariyer|başvur|proje|meslek|(^| )iş/,"career"],
    [/mesaj|arar mı|arayacak|yazar mı|yazacak|iletişim|haber|konuş/,"contact"],
    [/seviyor|sevgi|hissed|hoşlan|özlüyor|düşünüyor|benden hoş/,"feelings"],
    [/ilişki|aşk|sevgili|birlikte/,"love"]
];
const weight={A:1,B:1,C:0,D:0,E:-1,F:-1,G:1};
export function reading(cards,topic,question=""){
    const query=question.trim().toLocaleLowerCase("tr");
    const key=questions.find(([pattern])=>pattern.test(query))?.[1]??["general","love","career"][topic];
    const three=cards.length===3;
    const labels=three?["Geçmiş","Şimdi","Gelecek"]:["Günün kartı"];
    const entries=cards.map(({id,reversed},i)=>({
        name:deck[id][0],position:labels[i],direction:reversed?"Ters":"Düz",
        message:deck[id][reversed?2:1].replace(/^./,ch=>ch.toLocaleUpperCase("tr"))+"."
    }));
    const keys=cards.map(({id,reversed})=>pairs[id][reversed?1:0]);
    const [past,now,next]=three?keys:[null,keys[0],keys[0]];
    // A difficult past can temper the outlook without overruling present and future.
    const score=weight[next]*3+weight[now]*2+(three?weight[past]:0);
    const advice=answers[key];
    const answer=advice[score>=3?0:score<=-3?2:1];
    let reason=three
        ? "Geçmişte "+threads[past][0]+" seni etkilemiş olabilir. Bugün "+threads[now][1]+" sana iyi gelebilir. "+threads[next][2].replace(/^./,ch=>ch.toLocaleUpperCase("tr"))+"."
        : entries[0].message;
    if(three && key==="reunion"){
        const history={
            A:"Geçmişte hızlı alınan kararlar bazı konuların konuşulmadan kalmasına yol açmış olabilir.",
            B:"Birlikte iyi hissettiğiniz anılar seni yeniden denemeye çekiyor olabilir.",
            C:"Aranızda cevapsız kalan bir soru hâlâ aklını kurcalıyor olabilir.",
            D:"Uzun süren sessizlik, aranızda ne olduğunu anlamanı zorlaştırmış olabilir.",
            E:"Biten ilişkiye alışmakta zorlanman, geri dönme isteğini güçlendirmiş olabilir.",
            F:"Eski bir kırgınlık hâlâ aranızdaki güveni etkiliyor olabilir.",
            G:"İlişkiye verdiğin emeği geride bırakmak sana zor geliyor olabilir."
        };
        const focus={
            A:"İlk adımı atmak istiyorsan kısa, baskısız bir mesaj yeterli.",
            B:"Yakınlaşmanın en iyi işareti, ikinizin de konuşmak için çaba göstermesi.",
            C:"Önce ikinizin de yeniden denemek isteyip istemediğini anlaman gerekiyor.",
            D:"Şu an biraz beklemek, ne istediğini daha iyi anlamana yardımcı olabilir.",
            E:"Özlediğin şeyin o kişi mi yoksa alıştığın düzen mi olduğunu ayırt etmeye çalış.",
            F:"Konuşma yine suçlamaya dönüyorsa ara vermek ikinize de iyi gelebilir.",
            G:"Güveni yeniden kurmak için verilen sözlerin davranışlara yansıması önemli."
        };
        reason=history[past]+" "+focus[now];
    }
    const step=advice[3];
    return {entries,answer,reason,step,summary:[answer,reason,step].join(" ")};
}
