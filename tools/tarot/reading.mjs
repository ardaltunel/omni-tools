import {deck} from './deck.mjs';

const prompts = [
    ["Bu konuda kendi değerlerinle örtüşen en küçük adım hangisi?", "Bugün enerjini tek bir işe ayırsan neyi seçerdin?", "Hangi duyguna biraz daha alan açmak istiyorsun?", "Bu düşünceyi destekleyen somut bir kanıt var mı?", "Günlük düzeninde hangi küçük değişiklik sana iyi gelir?"],
    ["Sevgiyle ilgili hangi beklentin gerçekten sana ait?", "Yakınlık kurmak için nasıl bir ilk adım atabilirsin?", "Karşılık beklemeden hangi duygunu paylaşabilirsin?", "Karşındaki kişinin niyetini tahmin etmek yerine ona ne sorabilirsin?", "Sevildiğini hissettiren gündelik bir davranış ne olurdu?"],
    ["İş hayatında hangi ilkeni korumak istiyorsun?", "Hangi fikri küçük bir denemeyle sınayabilirsin?", "İşinde sana anlam veren şey ne?", "Bir sonraki kararın için hangi bilgiye ihtiyacın var?", "Geliştirmek istediğin beceriye bu hafta ne kadar zaman ayırabilirsin?"]
];
const fields = ["hayatında","duygusal hayatında","iş hayatında"];
// Local question matching, with the selected topic as a fallback.
const intentions=[
    [/barış|geri dön|eski sevg|ayrılık|tekrar bir araya/, "Aranızda yarım kalan bir konuşmayı hatırla.", "Yeniden yakınlaşmak için ikinizin de neyi değiştirmesi gerektiğine bak.", "Aynı döngüye dönmemek için hangi davranışın değiştiğini görmek isterdin?"],
    [/mesaj|arayacak|yazacak|iletişim|haber|konuş/, "Son konuşmanızda söylenmeden kalanları düşün.", "Beklediğin haberin sende hangi ihtiyaca karşılık geldiğini fark et.", "Bir yanıt beklerken kendi söylemek istediğin şeyi tek cümlede nasıl anlatırdın?"],
    [/seviyor|sevgi|ilişki|evlen|evlilik|aşk|hoşlan|hissed|eşim|birlikte/, "Yakınlık hissettiğin bir anı hatırla.", "Karşındaki kişinin sözleriyle davranışlarının ne kadar örtüştüğüne bak.", "Bu bağın karşılıklı olduğunu sana hangi somut davranış hissettirirdi?"],
    [/iş değiş|istifa|işten|yeni (bir )?iş|teklif|ayrılsam|işimi bırak/, "Bu değişimi ilk kez ne zaman istediğini düşün.", "Mevcut düzeninle olası yeni işin arasında senin için en önemli farkı belirle.", "Yeni bir işe geçmeden önce hangi koşulu netleştirmek seni rahatlatır?"],
    [/okul|sınav|eğitim|üniversite|ders/, "Sana daha önce iyi gelen bir çalışma biçimini düşün.", "Hazırlık sürecinde kontrol edebildiğin şeylere odaklan.", "Bugün hangi konuyu kısa bir tekrarla güçlendirebilirsin?"],
    [/para|borç|maddi|bütçe|gelir|maaş|kazanç/, "Parayla ilgili eski bir kararını düşün.", "Güven ihtiyacınla almak istediğin riski ayrı ayrı değerlendir.", "Hangi harcama için daha net bir sınıra ihtiyacın var?"],
    [/taşın|şehir|yurt dış|yurtdış|yeni ev/, "Bulunduğun yere bağlandığın ilk zamanı hatırla.", "Yeni bir yerde neyi değiştirmek, neyi yanında götürmek istediğini ayır.", "Taşınmadan önce oradaki gündelik hayatı nasıl deneyebilirsin?"],
    [/terfi|(^| )iş|kariyer|mülakat|başvur|proje|meslek/, "Seni bu hedefe yaklaştıran bir başarını hatırla.", "Emeğinin görünür olduğu ve olmadığı noktaları ayır.", "Bu hedef için kimden somut bir geri bildirim isteyebilirsin?"],
    [/seç|karar|hangisi|yapmalı|olmalı|beklemeli/, "Benzer bir seçimde seni yönlendiren şeyi hatırla.", "İki yolun da sana ne kazandıracağını ayrı ayrı düşün.", "Başkalarının beklentilerini bir anlığına bıraksan hangi yöne yaklaşırdın?"]
];
const themes = ["önceliklerin","harekete geçme biçimin","duyguların","düşünce kalıpların","gündelik alışkanlıkların"];
const family = id => id < 22 ? 0 : Math.floor((id-22)/14)+1;
export function reading(cards,topic,question='') {
    const three=cards.length===3;
    const labels=three?["Geçmiş","Şimdi","Gelecek"]:["Günün kartı"];
    const context=[
        ["Geçmişte verdiğin bir kararı düşün.", "Bugünkü önceliklerine bak.", "Yakın dönemde kendine şu olasılık için alan aç."],
        ["Yakınlık kurarken eski bir ilişkiden taşıdığın beklentiyi hatırla.", "Sevgi verirken ve kabul ederken nasıl hissettiğine dikkat et.", "Bundan sonraki bir karşılaşmada ya da konuşmada bu ihtimali gözet."],
        ["Önceki bir iş veya eğitim deneyiminde öğrendiklerine dön.", "Şu an üzerinde çalıştığın hedefi düşün.", "Yeni bir sorumluluğu değerlendirirken bu ihtimali hesaba kat."]
    ][topic];
    const query=question.trim().toLocaleLowerCase("tr");
    const intent=query && intentions.find(([pattern])=>pattern.test(query));
    if(intent){
        context[0]=intent[1];
        context[1]=intent[2];
    }
    const entries=cards.map(({id,reversed},i)=>({
        name:deck[id][0], position:labels[i], direction:reversed?"Ters":"Düz",
        message:context[three?i:1]+" "+deck[id][reversed?2:1].replace(/^./,ch=>ch.toLocaleUpperCase("tr"))+"."
    }));
    const now=cards[three?1:0];
    let bridge="";
    if(three){
        const [a,b,c]=cards.map(card=>family(card.id));
        const shared=a===b||a===c?a:b===c?b:null;
        bridge=shared!==null
            ? "Bu açılımda "+themes[shared]+" tekrar tekrar karşına çıkıyor. "
            : "Üç kartı bir arada okuduğunda öne çıkan tema, "+themes[c]+". ";
        bridge+=now.reversed
            ? "Bugünkü "+entries[1].name+" kartını, alıştığın yaklaşımı yeniden değerlendirmek için kullan. "
            : cards[2].reversed?"Bugünkü farkındalığını korursan son karttaki uyarıyı erkenden değerlendirebilirsin. "
            :"İlk karttaki dersi son kartın açtığı ihtimale taşımak senin elinde. ";
    }
    return {entries,summary:bridge+(intent?intent[3]:prompts[topic][family(now.id)])};
}
