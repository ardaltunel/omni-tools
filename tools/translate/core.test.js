const { test } = require("node:test");
const assert = require("node:assert/strict");
const { lookup, normalize, split, cleanOCR } = require("./core.js");

test("idioms require a complete utterance and the intended language pair", () => {
    assert.equal(lookup("Let’s call it a day.", "en", "tr"), "Bugünlük bu kadar.");
    assert.equal(lookup("İçime sinmedi!", "tr", "en"), "It didn't feel right to me!");
    assert.equal(lookup("Break a leg", "en", "tr"), "Bol şans");
    assert.equal(lookup("I might break a leg", "en", "tr"), null);
    assert.equal(lookup("Kolay gelsin", "tr", "fr"), null);
});
test("Turkish and English corrections preserve protected text", () => {
    assert.equal(normalize("Herkez gelecekmisin?", "tr"), "Herkes gelecek misin?");
    assert.equal(normalize("I am agree with you.", "en"), "I agree with you.");
    const text = 'https://test.example/herkez "herkez" herkez@test.com';
    assert.equal(normalize(text,"tr"), text);
    assert.equal(normalize("herkez","de"),"herkez");
});
test("line wrapping and paragraphs in screenshots", () => {
    assert.equal(cleanOCR("çevri-\r\nmiçi metin\nokuma\n\nYeni satır."), "çevrimiçi metin okuma\n\nYeni satır.");
});
test("encoded request limits preserve unicode and surrounding whitespace", () => {
    const text = "İlk cümle. İkinci cümle.\n\n" + "🌙".repeat(1300) + "  son.";
    const pieces = split(text,"tr");
    assert.ok(pieces.length > 1);
    assert.equal(pieces.map(x => x.body+x.gap).join(""), text);
    assert.ok(pieces.every(x => encodeURIComponent(x.body).length <= 4200));
    assert.equal(split("Hello!\n\nHow are you?", "en").length, 1);
});
