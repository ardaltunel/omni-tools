(function (root) {
    "use strict";

    // Only replace phrases with an unambiguous paraphrase in the same language.
    const rules = {
        tr: [
            ["herkez", "herkes"], ["birşey", "bir şey"], ["herşey", "her şey"],
            ["hiç bir şey", "hiçbir şey"], ["bir kaç", "birkaç"], ["yanlız", "yalnız"],
            ["farketmedim", "fark etmedim"], ["şuan", "şu an"], ["bugünki", "bugünkü"],
            ["geri iade", "iade"], ["yine tekrar", "tekrar"], ["ilk kez olarak", "ilk kez"],
            ["yaklaşık olarak", "yaklaşık"], ["henüz daha", "henüz"],
            ["etekleri zil çalıyor", "çok mutlu"],
            ["dört gözle bekliyorum", "sabırsızlıkla bekliyorum"],
            ["pireyi deve yapma", "küçük bir sorunu büyütme"],
            ["ağzından baklayı çıkar", "sakladığın şeyi söyle"],
            ["kafam kazan gibi", "zihnim çok yorgun"],
            ["elim ayağıma dolaştı", "heyecandan ne yapacağımı şaşırdım"],
            ["içime sinmedi", "beni tam olarak tatmin etmedi"],
            ["lafı dolandırma", "doğrudan konuya gir"],
            ["işi yokuşa sürüyor", "işi gereksiz yere zorlaştırıyor"],
            ["gözden kaçırdım", "fark etmedim"], ["kulak misafiri oldum", "istemeden duydum"]
        ],
        en: [
            ["could of been", "could have been"], ["would of been", "would have been"],
            ["should of been", "should have been"], ["didn't went", "didn't go"],
            ["did not went", "did not go"], ["I am agree", "I agree"],
            ["he don't know", "he doesn't know"], ["she don't know", "she doesn't know"],
            ["discuss about the", "discuss the"], ["in my personal opinion", "in my opinion"],
            ["at this point in time", "now"], ["I'm feeling under the weather", "I feel unwell"],
            ["it's raining cats and dogs", "it's raining very heavily"],
            ["let's call it a day", "let's stop working for today"],
            ["don't beat around the bush", "get straight to the point"],
            ["it costs an arm and a leg", "it is extremely expensive"],
            ["that's a piece of cake", "that's very easy"],
            ["I'm on the fence", "I haven't made up my mind"],
            ["keep me in the loop", "keep me informed"],
            ["I'll keep you posted", "I'll keep you informed"],
            ["let's touch base", "let's briefly discuss this"],
            ["the ball is in your court", "it's your turn to decide"]
        ]
    };
    // Full utterances only. Never replace a literal fragment inside a longer sentence.
    const phrases = [
        ["Kolay gelsin", "Hope your work goes smoothly"],
        ["Geçmiş olsun", "Get well soon"],
        ["Eline sağlık", "Thanks for making this"],
        ["Afiyet olsun", "Enjoy your meal"],
        ["İçime sinmedi", "It didn't feel right to me"],
        ["Bir taşla iki kuş vurduk", "We killed two birds with one stone"],
        ["Aklımdan çıkmış", "It slipped my mind"],
        ["Kulağa hoş geliyor", "That sounds good"],
        ["Seni dört gözle bekliyorum", "I can't wait to see you"],
        ["Gözüm üzerinde", "I've got my eye on you"],
        ["Bana haber ver", "Let me know"],
        ["Seni haberdar edeceğim", "I'll keep you posted"],
        ["Beni de haberdar et", "Keep me in the loop"],
        ["Yanlış anlama", "Don't get me wrong"],
        ["Karar sana kalmış", "It's up to you"],
        ["Kararsızım", "I'm on the fence"],
        ["Acele etme", "Take your time"],
        ["Lafı dolandırma", "Don't beat around the bush"],
        ["Bugünlük bu kadar", "Let's call it a day"],
        ["Bol şans", "Break a leg"],
        ["Kendimi pek iyi hissetmiyorum", "I'm feeling under the weather"],
        ["Bardaktan boşanırcasına yağmur yağıyor", "It's raining cats and dogs"],
        ["Bu çok kolay", "It's a piece of cake"],
        ["Bu çok pahalı", "It costs an arm and a leg"],
        ["Bu işte bir terslik var", "Something's fishy"],
        ["Bu konuda aynı fikirdeyiz", "We're on the same page"],
        ["Sorun değil", "No worries"],
        ["Rica ederim", "You're welcome"],
        ["Sana katılıyorum", "I agree with you"],
        ["Toplantıyı erteleyebilir miyiz", "Can we postpone the meeting"],
        ["En kısa sürede sana döneceğim", "I'll get back to you as soon as possible"]
    ];
    const key = (text,lang) => text.replaceAll("’", "'").replace(/\s+/gu," ").trim().toLocaleLowerCase(lang);
    const memory = {tr:new Map(),en:new Map()};
    for (const [tr,en] of phrases) {
        if (en !== "Break a leg") memory.tr.set(key(tr,"tr"), en);
        memory.en.set(key(en,"en"), tr);
    }
    function lookup(text, from, to) {
        if (!["tr","en"].includes(to)) return null;
        const lang = to === "tr" ? "en" : "tr";
        if (from !== lang && from !== "auto") return null;
        const mark = text.match(/[.!?…]+$/u)?.[0] || "";
        const hit = memory[lang].get(key(text.slice(0,text.length-mark.length),lang));
        return hit ? hit + mark : null;
    }

    const compiled = {};
    for (const [lang, pairs] of Object.entries(rules)) {
        compiled[lang] = pairs.map(([phrase, replacement]) => [
            new RegExp("(?<![\\p{L}\\p{N}_])" + phrase.replaceAll("'", "['’]") + "(?![\\p{L}\\p{N}_])", "giu"),
            replacement
        ]);
    }

    function normalize(text, lang) {
        const list = compiled[lang];
        if (!list) return text;
        // Exclude links, literal strings, inline code and email addresses.
        return text.split(/(\x60[^\x60]*\x60|"[^"]*"|“[^”]*”|(?:https?:\/\/|www\.)\S+|\S+@\S+)/giu)
            .map((part, i) => {
                if (i % 2) return part;
                let value = part.normalize("NFC").replace(/(\p{L})[ \t]+([,;!?])/gu, "$1$2");
                if (lang === "tr") {
                    value = value.replace(/(\p{L}{2,})(mısın|misin|musun|müsün)(?=\s*\?)/giu, "$1 $2");
                }
                for (const [pattern, replacement] of list) {
                    value = value.replace(pattern, match => {
                        if (match === match.toLocaleUpperCase(lang)) return replacement.toLocaleUpperCase(lang);
                        if (/^\p{Lu}/u.test(match)) return replacement[0].toLocaleUpperCase(lang) + replacement.slice(1);
                        return replacement;
                    });
                }
                return value;
            }).join("");
    }

    function cleanOCR(text) {
        return text.replace(/\r\n?/g, "\n").replace(/\u00ad/g, "")
            .replace(/(\p{Ll})-\n(?=\p{Ll})/gu, "$1")
            .replace(/([\p{Ll},])\n(?=\p{Ll})/gu, "$1 ").trim();
    }

    // Preserve sentence boundaries and separators. Even long unbroken strings
    // must fit the encoded request budget without splitting surrogate pairs.
    function split(text, lang, budget = 4200) {
        const chunks = [];
        let current = "", cost = 0;
        function push() {
            if (!current) return;
            const body = current.trimEnd();
            chunks.push({ body, gap: current.slice(body.length) });
            current = "";
            cost = 0;
        }
        function add(s, depth = 0) {
            const size = encodeURIComponent(s).length;
            if (cost + size > budget) push();
            if (size > budget && depth < 2) {
                const units = depth ? Array.from(s) : s.match(/\S+\s*|\s+/gu);
                for (const unit of units) add(unit, depth + 1);
                return;
            }
            current += s;
            cost += size;
        }
        const iterator = typeof Intl.Segmenter === "function"
            ? new Intl.Segmenter(lang === "auto" ? undefined : lang, { granularity: "sentence" }).segment(text)
            : [{ segment: text }];
        for (const { segment } of iterator) {
            add(segment);
        }
        push();
        return chunks;
    }

    const api = { normalize, cleanOCR, split, lookup };
    if (typeof module !== "undefined") module.exports = api;
    else root.OmniTranslate = api;
})(globalThis);
