import {deck} from './deck.mjs';

const prompts = [
    ["Bu konuda kendi değerlerinle örtüşen en küçük adım hangisi?", "Bugün enerjini tek bir işe ayırsan neyi seçerdin?", "Hangi duyguna biraz daha alan açmak istiyorsun?", "Bu düşünceyi destekleyen somut bir kanıt var mı?", "Günlük düzeninde hangi küçük değişiklik sana iyi gelir?"],
    ["Sevgiyle ilgili hangi beklentin gerçekten sana ait?", "Yakınlık kurmak için nasıl bir ilk adım atabilirsin?", "Karşılık beklemeden hangi duygunu paylaşabilirsin?", "Karşındaki kişinin niyetini tahmin etmek yerine ona ne sorabilirsin?", "Sevildiğini hissettiren gündelik bir davranış ne olurdu?"],
    ["İş hayatında hangi ilkeni korumak istiyorsun?", "Hangi fikri küçük bir denemeyle sınayabilirsin?", "İşinde sana anlam veren şey ne?", "Bir sonraki kararın için hangi bilgiye ihtiyacın var?", "Geliştirmek istediğin beceriye bu hafta ne kadar zaman ayırabilirsin?"]
];
const fields = ["hayatında","duygusal hayatında","iş hayatında"];
const themes = ["önceliklerin","harekete geçme biçimin","duyguların","düşünce kalıpların","gündelik alışkanlıkların"];
const family = id => id < 22 ? 0 : Math.floor((id-22)/14)+1;
export function reading(cards,topic) {
    const three=cards.length===3;
    const labels=three?["Geçmiş","Şimdi","Gelecek"]:["Günün kartı"];
    const context=[
        ["Geçmişte verdiğin bir kararı düşün.", "Bugünkü önceliklerine bak.", "Yakın dönemde kendine şu olasılık için alan aç."],
        ["Yakınlık kurarken eski bir ilişkiden taşıdığın beklentiyi hatırla.", "Sevgi verirken ve kabul ederken nasıl hissettiğine dikkat et.", "Bundan sonraki bir karşılaşmada ya da konuşmada bu ihtimali gözet."],
        ["Önceki bir iş veya eğitim deneyiminde öğrendiklerine dön.", "Şu an üzerinde çalıştığın hedefi düşün.", "Yeni bir sorumluluğu değerlendirirken bu ihtimali hesaba kat."]
    ][topic];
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
            : "Bu üç kartı birbirine bağlayan nokta, bugün vereceğin kararın "+themes[c]+" üzerinde bırakabileceği iz. ";
        bridge+=now.reversed
            ? "Bugünkü "+entries[1].name+" kartını, alıştığın yaklaşımı yeniden değerlendirmek için kullan. "
            : cards[2].reversed?"Bugünkü farkındalığını korursan son karttaki uyarıyı erkenden değerlendirebilirsin. "
            :"İlk karttaki dersi son kartın açtığı ihtimale taşımak senin elinde. ";
    }
    return {entries,summary:bridge+prompts[topic][family(now.id)]};
}
