const parollaRoot = document.getElementById("parolla");
const parollaStartButton = document.getElementById("parolla-start");
const parollaEndButton = document.getElementById("parolla-end");
const parollaPassButton = document.getElementById("parolla-pass");
const parollaForm = document.getElementById("parolla-form");
const parollaAnswer = document.getElementById("parolla-answer");
const parollaPlay = document.getElementById("parolla-play");
const parollaFinal = document.getElementById("parolla-final");
const parollaTime = document.getElementById("parolla-time");
const parollaScore = document.getElementById("parolla-score");
const parollaProgress = document.getElementById("parolla-progress");
const parollaLetter = document.getElementById("parolla-letter");
const parollaQuestion = document.getElementById("parolla-question");
const parollaFeedback = document.getElementById("parolla-feedback");
const parollaCorrect = document.getElementById("parolla-correct");
const parollaWrong = document.getElementById("parolla-wrong");
const parollaPassed = document.getElementById("parolla-passed");
const parollaLetterList = document.getElementById("parolla-letter-list");
const parollaCategory = document.getElementById("parolla-category");
const parollaOutcome = document.getElementById("parolla-outcome");
const parollaVolume = document.getElementById("parolla-volume");
const parollaMute = document.getElementById("parolla-mute");
const parollaPercent = document.getElementById("parolla-percent");
const parollaFinalAnswered = document.getElementById("parolla-final-answered");
const parollaFinalWrongAnswers = document.getElementById("parolla-final-wrong-answers");
const parollaFinalPassedLetters = document.getElementById("parolla-final-passed-letters");

const parollaAlphabet = ["A", "B", "C", "Ç", "D", "E", "F", "G", "H", "I", "İ", "J", "K", "L", "M", "N", "O", "Ö", "P", "R", "S", "Ş", "T", "U", "Ü", "V", "Y", "Z"];
const parollaDurationSeconds = 5 * 60;
const parollaAnswerSuffixes = ["ulusalparki", "yanardagi", "daglari", "okyanusu", "bogazi", "denizi", "nehri", "dagi", "golu"];
let parollaAutoStarted = false;
let parollaAudioContext = null;

const parollaState = {
    questions: [],
    currentIndex: 0,
    secondsLeft: parollaDurationSeconds,
    score: 0,
    correct: 0,
    wrong: 0,
    passed: 0,
    answers: [],
    statusByLetter: {},
    playing: false,
    timerStarted: false,
    timerId: null,
};

function initParolla() {
    if (!parollaRoot) return;
    parollaStartButton.addEventListener("click", startParollaGame);
    parollaEndButton.addEventListener("click", () => finishParollaGame("early"));
    parollaPassButton.addEventListener("click", passParollaQuestion);
    parollaForm.addEventListener("submit", submitParollaAnswer);
    parollaAnswer.addEventListener("input", startParollaTimer);
    document.addEventListener("tool-activated", handleParollaActivation);
    window.addEventListener("beforeunload", clearParollaTimer);
    initParollaVolume();
    parollaAlphabet.forEach((letter, index) => {
        const tile = document.createElement("span");
        const angle = (index / parollaAlphabet.length) * 2 * Math.PI;
        tile.style.left = `${50 + 44.8 * Math.sin(angle)}%`;
        tile.style.top = `${50 - 44.8 * Math.cos(angle)}%`;
        tile.setAttribute("role", "listitem");
        tile.textContent = letter;
        parollaLetterList.append(tile);
    });
    if (parollaRoot.classList.contains("active")) {
        parollaAutoStarted = true;
        startParollaGame();
    }
}

function handleParollaActivation(event) {
    if (event.detail?.tool !== "parolla" || parollaAutoStarted) return;
    parollaAutoStarted = true;
    startParollaGame();
}

function startParollaGame() {
    clearParollaTimer();
    parollaState.questions = buildParollaRound();
    parollaState.currentIndex = 0;
    parollaState.secondsLeft = parollaDurationSeconds;
    parollaState.score = 0;
    parollaState.correct = 0;
    parollaState.wrong = 0;
    parollaState.passed = 0;
    parollaState.answers = [];
    parollaState.statusByLetter = {};
    parollaState.playing = true;
    parollaState.timerStarted = false;

    parollaFinal.hidden = true;
    parollaPlay.hidden = false;
    showParollaFeedback("İlk harfi yazdığında veya pas geçtiğinde süre başlar.", "muted");

    renderParollaHud();
    renderParollaLetterList();
    renderParollaQuestion();
    if (window.matchMedia("(pointer:fine)").matches) parollaAnswer.focus({ preventScroll: true });
}

function buildParollaRound() {
    const questionsByLetter = groupParollaQuestionsByLetter();
    return parollaAlphabet.map((letter) => {
        const options = questionsByLetter[letter] || [];
        return options[Math.floor(Math.random() * options.length)];
    }).filter(Boolean);
}

function groupParollaQuestionsByLetter() {
    return (window.ParollaQuestions || []).reduce((groups, question) => {
        groups[question.letter] = groups[question.letter] || [];
        groups[question.letter].push(question);
        return groups;
    }, {});
}

function tickParollaTimer() {
    parollaState.secondsLeft -= 1;
    renderParollaHud();
    if (parollaState.secondsLeft <= 0) {
        finishParollaGame("time");
    }
}

function submitParollaAnswer(event) {
    event.preventDefault();
    if (!parollaState.playing) return;

    const value = parollaAnswer.value.trim();
    if (!value) {
        showParollaFeedback("Boş cevap kabul edilmez.", "error");
        return;
    }

    startParollaTimer();

    if (normalizeParollaAnswer(value) === "pas") {
        passParollaQuestion();
        return;
    }

    const question = getCurrentParollaQuestion();
    const isCorrect = isParollaAnswerCorrect(value, question.answers);

    const previousAnswer = findParollaAnswer(question.letter);
    if (previousAnswer?.status === "passed") {
        parollaState.passed -= 1;
    }

    recordParollaAnswer({
        letter: question.letter,
        question: question.question,
        given: value,
        correctAnswer: question.answers[0],
        status: isCorrect ? "correct" : "wrong",
        points: isCorrect ? question.points : 0,
    });

    parollaState.statusByLetter[question.letter] = isCorrect ? "correct" : "wrong";
    if (isCorrect) {
        parollaState.correct += 1;
        parollaState.score += question.points;
        playParollaSound("correct");
        showParollaFeedback(`Doğru: +${question.points}`, "success");
    } else {
        parollaState.wrong += 1;
        playParollaSound("wrong");
        showParollaFeedback("Yanlış", "error");
    }

    goToNextParollaQuestion();
}

function passParollaQuestion() {
    if (!parollaState.playing) return;
    startParollaTimer();
    const question = getCurrentParollaQuestion();
    const previousAnswer = findParollaAnswer(question.letter);
    if (!previousAnswer || previousAnswer.status !== "passed") {
        parollaState.passed += 1;
    }
    parollaState.statusByLetter[question.letter] = "passed";
    recordParollaAnswer({
        letter: question.letter,
        question: question.question,
        given: "",
        correctAnswer: question.answers[0],
        status: "passed",
        points: 0,
    });
    showParollaFeedback("Pas geçildi", "muted");
    moveCurrentParollaQuestionToEnd();
    renderParollaHud();
    renderParollaLetterList();
    renderParollaQuestion();
    parollaAnswer.focus();
}

function goToNextParollaQuestion() {
    parollaState.currentIndex += 1;
    renderParollaHud();
    renderParollaLetterList();

    if (parollaState.currentIndex >= parollaState.questions.length) {
        finishParollaGame("complete");
        return;
    }

    parollaAnswer.value = "";
    renderParollaQuestion();
    parollaAnswer.focus();
}

function moveCurrentParollaQuestionToEnd() {
    const [question] = parollaState.questions.splice(parollaState.currentIndex, 1);
    if (question) {
        parollaState.questions.push(question);
    }
    if (parollaState.currentIndex >= parollaState.questions.length) {
        parollaState.currentIndex = Math.max(parollaState.questions.length - 1, 0);
    }
}

function renderParollaQuestion() {
    const question = getCurrentParollaQuestion();
    if (!question) return;
    parollaLetter.textContent = question.letter;
    parollaCategory.textContent = `${question.letter} harfi · ${question.category} · ${question.points} puan`;
    parollaQuestion.textContent = question.question;
    if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        parollaLetter.animate([
            { transform: "perspective(450px) rotateX(-65deg)", opacity: 0 },
            { transform: "perspective(450px) rotateX(0)", opacity: 1 },
        ], { duration: 320, easing: "ease-out" });
    }
    parollaAnswer.value = "";
}

function renderParollaHud() {
    parollaTime.textContent = formatParollaTime(parollaState.secondsLeft);
    parollaRoot.style.setProperty("--remaining", `${100 * parollaState.secondsLeft / parollaDurationSeconds}%`);
    parollaTime.classList.toggle("urgent", parollaState.secondsLeft <= 30);
    parollaScore.textContent = parollaState.score;
    const total = parollaState.questions.length;
    const progress = parollaState.playing ? Math.min(parollaState.currentIndex + 1, total) : parollaState.answers.length;
    parollaProgress.textContent = `${progress}/${total}`;
    parollaCorrect.textContent = parollaState.correct;
    parollaWrong.textContent = parollaState.wrong;
    parollaPassed.textContent = parollaState.passed;
}

function renderParollaLetterList() {
    const activeLetter = getCurrentParollaQuestion()?.letter;
    const labels = { correct: "doğru", wrong: "yanlış", passed: "pas" };
    parollaAlphabet.forEach((letter, index) => {
        const status = parollaState.statusByLetter[letter] || "";
        const tile = parollaLetterList.children[index];
        const active = parollaState.playing && letter === activeLetter;
        tile.className = active ? "current" : status;
        tile.setAttribute("aria-label", `${letter}, ${active ? "sıradaki" : labels[status] || "bekliyor"}`);
    });
}

function finishParollaGame(reason) {
    if (!parollaState.playing && reason !== "early") return;
    clearParollaTimer();
    parollaState.playing = false;
    parollaPlay.hidden = true;
    parollaFinal.hidden = false;
    parollaFinal.querySelectorAll("details").forEach(item => item.open = false);
    parollaOutcome.textContent = reason === "time" ? "Süre doldu" : reason === "complete" ? "Tur tamamlandı" : "Tur bitti";
    parollaLetter.textContent = "✓";
    parollaFeedback.textContent = "";

    const answeredLetters = parollaState.answers
        .filter((answer) => answer.status === "correct" || answer.status === "wrong");
    const wrongAnswers = parollaState.answers
        .filter((answer) => answer.status === "wrong");
    const passedLetters = parollaState.answers
        .filter((answer) => answer.status === "passed");

    renderParollaFinalAnswered(answeredLetters);
    renderParollaFinalWrongAnswers(wrongAnswers);
    renderParollaFinalPassedLetters(passedLetters);
    renderParollaHud();
    renderParollaLetterList();
}

function renderParollaFinalAnswered(answers) {
    parollaFinalAnswered.replaceChildren();
    parollaFinalAnswered.className = "parolla-final-list-content parolla-final-chip-list";

    if (!answers.length) {
        parollaFinalAnswered.append(createParollaEmptyState("Henüz cevaplanan harf yok."));
        return;
    }

    answers.forEach((answer) => {
        const chip = document.createElement("span");
        chip.className = `parolla-result-chip ${answer.status}`;
        chip.textContent = answer.letter;
        chip.title = answer.status === "correct" ? "Doğru cevaplandı" : "Yanlış cevaplandı";
        parollaFinalAnswered.append(chip);
    });
}

function renderParollaFinalWrongAnswers(answers) {
    renderParollaAnswerReview(parollaFinalWrongAnswers, answers, {
        status: "wrong",
        emptyMessage: "Yanlış cevap yok.",
        showGivenAnswer: true,
    });
}

function renderParollaFinalPassedLetters(answers) {
    renderParollaAnswerReview(parollaFinalPassedLetters, answers, {
        status: "passed",
        emptyMessage: "Pas geçilen soru yok.",
        showGivenAnswer: false,
    });
}

function renderParollaAnswerReview(container, answers, options) {
    container.replaceChildren();
    container.className = "parolla-final-list-content parolla-review-list";

    if (!answers.length) {
        container.append(createParollaEmptyState(options.emptyMessage));
        return;
    }

    answers.forEach((answer) => {
        const row = document.createElement("article");
        row.className = `parolla-review-row ${options.status}`;

        const letter = document.createElement("span");
        letter.className = "parolla-review-letter";
        letter.textContent = answer.letter;
        letter.setAttribute("aria-hidden", "true");

        const body = document.createElement("div");
        body.className = "parolla-review-body";

        const question = createParollaReviewField("Soru", answer.question, "parolla-review-question");
        const details = document.createElement("div");
        details.className = "parolla-review-details";

        if (options.showGivenAnswer) {
            details.append(createParollaReviewField("Senin cevabın", answer.given || "-"));
        }
        details.append(createParollaReviewField("Doğru cevap", answer.correctAnswer, "correct-answer"));

        body.append(question, details);
        row.append(letter, body);
        container.append(row);
    });
}

function createParollaReviewField(labelText, value, className = "") {
    const field = document.createElement("p");
    if (className) field.className = className;

    const label = document.createElement("span");
    label.textContent = labelText;
    const content = document.createElement("strong");
    content.textContent = value;

    field.append(label, content);
    return field;
}

function createParollaEmptyState(message) {
    const empty = document.createElement("span");
    empty.className = "parolla-final-empty";
    empty.textContent = message;
    return empty;
}

function getCurrentParollaQuestion() {
    return parollaState.questions[parollaState.currentIndex];
}

function showParollaFeedback(message, type) {
    parollaFeedback.textContent = message;
    parollaFeedback.className = `parolla-feedback ${type}`;
}

function findParollaAnswer(letter) {
    return parollaState.answers.find((answer) => answer.letter === letter);
}

function recordParollaAnswer(answer) {
    const existingIndex = parollaState.answers.findIndex((item) => item.letter === answer.letter);
    if (existingIndex >= 0) {
        parollaState.answers[existingIndex] = answer;
        return;
    }
    parollaState.answers.push(answer);
}

function startParollaTimer() {
    if (!parollaState.playing || parollaState.timerStarted) return;
    parollaState.timerStarted = true;
    parollaFeedback.textContent = "";
    parollaState.timerId = setInterval(tickParollaTimer, 1000);
}

function initParollaVolume() {
    let lastVolume = 100;
    function apply(level) {
        if (level > 0) lastVolume = level;
        parollaVolume.value = level;
        parollaPercent.value = `%${level}`;
        parollaMute.setAttribute("aria-pressed", String(level > 0));
        parollaMute.setAttribute("aria-label", level ? "Sesi kapat" : "Sesi aç");
        try {
            localStorage.setItem("parolla-volume", JSON.stringify({ level, lastVolume }));
        } catch { /* Ses ayarı bu oturumda geçerli kalır. */ }
    }
    try {
        const saved = JSON.parse(localStorage.getItem("parolla-volume"));
        if (saved?.lastVolume > 0 && saved.lastVolume <= 100) lastVolume = Number(saved.lastVolume);
        if (Number.isInteger(saved?.level) && saved.level >= 0 && saved.level <= 100) apply(saved.level);
    } catch { /* Varsayılan ses düzeyini koru. */ }
    parollaMute.addEventListener("click", () => apply(parollaVolume.valueAsNumber ? 0 : lastVolume));
    parollaVolume.addEventListener("input", () => apply(parollaVolume.valueAsNumber));
}

function playParollaSound(type) {
    if (!parollaVolume.valueAsNumber) return;
    const AudioContextConstructor = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextConstructor) return;

    parollaAudioContext = parollaAudioContext || new AudioContextConstructor();
    const context = parollaAudioContext;
    if (context.state === "suspended") {
        context.resume();
    }

    const oscillator = context.createOscillator();
    const gain = context.createGain();
    const now = context.currentTime;
    const isCorrect = type === "correct";

    oscillator.type = isCorrect ? "sine" : "triangle";
    oscillator.frequency.setValueAtTime(isCorrect ? 640 : 180, now);
    oscillator.frequency.exponentialRampToValueAtTime(isCorrect ? 880 : 120, now + 0.14);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.12 * parollaVolume.valueAsNumber / 100, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);

    oscillator.connect(gain);
    gain.connect(context.destination);
    oscillator.start(now);
    oscillator.stop(now + 0.2);
}

function clearParollaTimer() {
    if (parollaState.timerId) {
        clearInterval(parollaState.timerId);
        parollaState.timerId = null;
    }
    parollaState.timerStarted = false;
}

function formatParollaTime(seconds) {
    const safeSeconds = Math.max(seconds, 0);
    const minutes = Math.floor(safeSeconds / 60);
    const remainingSeconds = safeSeconds % 60;
    return `${String(minutes).padStart(2, "0")}:${String(remainingSeconds).padStart(2, "0")}`;
}

function normalizeParollaAnswer(value) {
    return String(value || "")
        .trim()
        .toLocaleLowerCase("tr-TR")
        .normalize("NFKD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/ç/g, "c")
        .replace(/ğ/g, "g")
        .replace(/[ıi]/g, "i")
        .replace(/ö/g, "o")
        .replace(/ş/g, "s")
        .replace(/ü/g, "u")
        .replace(/[^a-z0-9]/g, "");
}

function getParollaAnswerForms(value) {
    const normalized = normalizeParollaAnswer(value);
    const forms = new Set([normalized]);
    const suffix = parollaAnswerSuffixes.find((item) => normalized.endsWith(item) && normalized.length > item.length + 1);
    if (suffix) forms.add(normalized.slice(0, -suffix.length));
    return forms;
}

function isParollaAnswerCorrect(value, acceptedAnswers) {
    const givenForms = getParollaAnswerForms(value);
    return acceptedAnswers.some((answer) => {
        const acceptedForms = getParollaAnswerForms(answer);
        return Array.from(acceptedForms).some((form) => givenForms.has(form));
    });
}

initParolla();
