/**
 * تحدي مصر القديمة — لعبة أسئلة من سلسلة «ما وراء الزمن».
 * Project: Ma Wara al-Zaman — Ancient Egypt Quiz
 * Author and owner: Belal Kharoba (بلال خروبة)
 * (c) 2026 Belal Kharoba. All rights reserved.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CopyButton, FileCard, useLocalState } from './lib/instinct-files';
import { countComplete, countOpen, countPlay } from './lib/counters';
import stageData from './stages.json';
import hero from './photos/giza.jpg';
import themeMp3Url from './audio/theme.mp3';
import { STAGE_IMAGES } from './stages/manifest';
import episodeData from './episodes.json';
import { APP_VERSION } from './version';

type Screen = 'menu' | 'map' | 'intro' | 'play' | 'result' | 'shop' | 'howto' | 'episodes';
type Sfx = 'correct' | 'wrong' | 'tick' | 'win' | 'lose' | 'tap' | 'coin';
type HelperId = 'hint' | 'attempt' | 'heart' | 'skip';
type Progress = { cleared: Record<string, number>; best: Record<string, number>; gold: number; hearts?: number; heartsAt?: number; at?: Record<string, number> };

type SourceKind = 'primary' | 'study' | 'museum' | 'encyclopedia';
type QSource = { kind?: SourceKind; label: string; url?: string; ref?: string; unverified?: boolean };
type RawQuestion = { q: string; options: string[]; answer: number; explain: string; source?: string; sources?: QSource[] };
type Stage = { id: string; title: string; intro: string; takeaway: string; group?: string; accent?: string; image?: string; questions: RawQuestion[] };

/** حلقة من قائمة «الحلقات» — اللينك بيفتح على فيسبوك بره اللعبة. */
type Episode = { kind: 'episode' | 'series'; number?: number; title: string; url: string };

const EPISODES = episodeData as Episode[];

/** لينك اللعبة اللي بيتحط في رسالة المشاركة. */
const GAME_URL = 'https://belalkharoba.github.io/mawara-al-zaman/';

/** الجسر اللي نسخة التطبيق بتعرّفه للعبة عشان تفتح شيت المشاركة الأصلي. */
type NativeShare = { share?: (text: string) => void };

const nativeShare = (): NativeShare | undefined => (window as unknown as { MawarShare?: NativeShare }).MawarShare;

const episodeShareText = (episode: Episode) =>
    `حلقة «${episode.title}» من سلسلة ما وراء الزمن — شوفها على فيسبوك: ${episode.url}\nاللعبة: ${GAME_URL}`;

const GAME_SHARE_TEXT = `لعبة ما وراء الزمن — تحدي مصر القديمة. العب من هنا: ${GAME_URL}`;

const THEME_MP3 = themeMp3Url;

/** جوه تطبيق الأندرويد مش بنعرض زرار التحميل (مفيش ملف APK جوه التطبيق نفسه). */
const INSIDE_APP = typeof window !== 'undefined' && /appassets\.androidplatform\.net$/i.test(window.location.hostname);

/** الجهاز اللي اللاعب فاتح منه — بنقدّم له الطريقة الأسهل ليه. */
const IS_IOS = typeof navigator !== 'undefined' && (/iPhone|iPad|iPod/i.test(navigator.userAgent)
    || (navigator.platform === 'MacIntel' && (navigator.maxTouchPoints || 0) > 1));

/**
 * زرار تحديث اللعبة: بيقارن رقم النسخة اللي شغالة عند اللاعب بالرقم اللي على الموقع.
 * على المتصفح بيعمل تحديث حقيقي (كاش + service worker)، وجوه التطبيق بيطلب من
 * النسخة المثبتة تنزّل الحزمة الجديدة وتفتح شاشة التثبيت.
 */
const VERSION_BASE = INSIDE_APP ? 'https://belalkharoba.github.io/mawara-al-zaman/' : '';
const VERSION_FILES = ['version.svg', 'version.json'];
const APP_DOWNLOAD_URL = 'https://belalkharoba.github.io/mawara-al-zaman/apk/mawara-al-zaman.apk';

type UpdateState = 'idle' | 'checking' | 'same' | 'found' | 'updating' | 'installing' | 'downloaded' | 'failed' | 'unknown';

/** الجسر اللي نسخة التطبيق بتعرّفه للعبة عشان تنزّل وتفتح شاشة التثبيت. */
type NativeUpdater = {
    versionCode?: () => string | number;
    downloadAndInstall?: (url: string) => void;
};

const nativeUpdater = (): NativeUpdater | undefined => (window as unknown as { MawarUpdate?: NativeUpdater }).MawarUpdate;

const versionParts = (value: string) => value.split('.').map((part) => Number(part.replace(/\D/g, '')) || 0);

/** بيقارن رقمين نسخة: بيرجّع true لو b أحدث من a. */
function isNewer(a: string, b: string): boolean {
    const left = versionParts(a);
    const right = versionParts(b);
    const length = Math.max(left.length, right.length);
    for (let i = 0; i < length; i += 1) {
        const one = left[i] ?? 0;
        const two = right[i] ?? 0;
        if (two > one) return true;
        if (two < one) return false;
    }
    return false;
}

function isStandaloneApp(): boolean {
    try {
        if (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) return true;
        return (navigator as unknown as { standalone?: boolean }).standalone === true;
    } catch {
        return false;
    }
}

/**
 * صور المراحل: الصور بتتحط في src/stages/ بأسماء معرّفات المراحل،
 * وحقل `image` في stages.json بيبقى اسم الملف بس (predynastic.jpg).
 * الملف src/stages/manifest.ts بيتولّد بأمر `npm run stages`،
 * ولو الصورة مش موجودة الكارت بيرجع شكله العادي من غير أي صورة أو تعتيم.
 */
function stageArtUrl(name?: string): string | undefined {
    if (!name) return undefined;
    const file = name.trim().replace(/^.*[\\/]/, '');
    if (!file) return undefined;
    return STAGE_IMAGES[file];
}

/** طبقة صورة خلف كارت المرحلة في الخريطة، بتظهر بس لو الصورة موجودة فعلًا. */
function StageArt({ name }: { name?: string }) {
    const href = stageArtUrl(name);
    if (!href) return null;
    return <>
        <span className="mwq-stage-art" style={{ backgroundImage: `url(${href})` }} aria-hidden="true" />
        <span className="mwq-stage-art-shade" aria-hidden="true" />
    </>;
}

/** صورة كبيرة فوق شاشة مقدمة المرحلة، بتظهر بس لو موجودة. */
function StageHero({ name }: { name?: string }) {
    const href = stageArtUrl(name);
    if (!href) return null;
    return <img className="mwq-stage-hero" src={href} alt="" />;
}

const AR_DIGITS = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
const toArDigits = (value: string) => value.replace(/[0-9]/g, (digit) => AR_DIGITS[Number(digit)]);

const isHttpUrl = (value: string) => /^https?:\/\/\S+$/i.test(value.trim());

/**
 * بنك المصادر: كل سؤال ممكن يكون معاه أكتر من مصدر، وكل مصدر بيتعلّم بنوعه
 * عشان اللاعب يفرّق بين الأثر الأصلي والدراسة الحديثة والموسوعة.
 * الحقل القديم `source` لسه شغال، وأي سؤال ليه `sources` بيتعرض بالشكل الجديد.
 */
const SOURCE_KIND_LABEL: Record<SourceKind, string> = {
    primary: 'مصدر أولي',
    museum: 'متحف / وزارة',
    encyclopedia: 'موسوعة',
    study: 'دراسة حديثة',
};

const CONTENT_VERSION = (stageData as { version?: number }).version ?? 1;

function SourceList({ question }: { question: RawQuestion }) {
    const list = question.sources && question.sources.length ? question.sources : null;
    if (!list) {
        if (!question.source) return null;
        return isHttpUrl(question.source)
            ? <a className="mwq-srclink" href={question.source.trim()} target="_blank" rel="noreferrer">المصدر</a>
            : <p className="mwq-srcnote"><span className="mwq-srclabel">المصدر</span><span dir="auto">{question.source}</span></p>;
    }
    return <div className="mwq-sources">
        <p className="mwq-sources-title">المصادر</p>
        <ul className="mwq-sources-list">
            {list.map((item, index) => <li className="mwq-source" key={index}>
                {item.kind ? <span className={`mwq-srckind mwq-srckind--${item.kind}`}>{SOURCE_KIND_LABEL[item.kind]}</span> : null}
                <span className="mwq-source-label" dir="auto">{toArDigits(item.label)}</span>
                {item.ref ? <span className="mwq-source-ref" dir="auto">{toArDigits(item.ref)}</span> : null}
                {item.unverified ? <span className="mwq-srcflag">مرجع كتابي — مش متحقق منه أونلاين</span> : null}
                {item.url ? <a className="mwq-srclink mwq-srclink--inline" href={item.url} target="_blank" rel="noreferrer">افتح المصدر ↗</a> : null}
            </li>)}
        </ul>
    </div>;
}

const ACCENTS: Record<string, string> = {
    predynastic: '#c9a227',
    'old-kingdom': '#d9a94b',
    'middle-kingdom': '#6fae8f',
    'new-kingdom': '#7c9fd6',
    'late-period': '#cf8f63',
    ptolemaic: '#b878a4',
    roman: '#9b8fb8',
    'arab-conquest': '#7fa87f',
    fatimid: '#58a3a8',
    'ayyubid-mamluk': '#c9b45a',
    ottoman: '#a85c5c',
    'muhammad-ali': '#b08a5a',
    'occupation-1919': '#8f9bb3',
    'revolution-1952': '#b08c3a',
    '1970-2011': '#6f8fa8',
    '2011-today': '#c76f6f',
    rashidun: '#4f9b8a',
    umayyad: '#5b8fa8',
    abbasid: '#6f9b5a',
    andalus: '#a88f4f',
    'ottoman-empire': '#8f7fb8',
    'ancient-world': '#b07a5a',
    'medieval-europe': '#7a9bb0',
    'industrial-world-wars': '#9b6f9b',
    'world-1945-today': '#6f8f7f',
    geography: '#4f9bb5',
    'science-inventions': '#a07bc0',
    'arab-world-today': '#c46f5a',
};

/** Rewarded ads are switched on here once an ad account exists. */
const ADS = { enabled: false };

const SECONDS = 20;
const HEARTS = 5;
const REGEN_MS = 60 * 60 * 1000;
const HEART_PRICE = 100;
const LETTERS = ['أ', 'ب', 'ج', 'د'];
const DIGITS = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];

const HELPERS: { id: HelperId; name: string; desc: string; price: number }[] = [
    { id: 'hint', name: 'مسح اختيارين', desc: 'بيشيل اختيارين غلط من السؤال', price: 60 },
    { id: 'attempt', name: 'محاولة زيادة', desc: 'محاولة كمان في السؤال الحالي', price: 80 },
    { id: 'heart', name: 'قلب زيادة', desc: 'بيرجّع قلب من اللي خسرته', price: HEART_PRICE },
    { id: 'skip', name: 'تخطي سؤال', desc: 'يعدّي السؤال من غير ما تخسر قلب', price: 150 },
];

const PACKS = [
    { amount: 500, tag: 'بداية' },
    { amount: 1200, tag: 'الأكثر توفير' },
    { amount: 2500, tag: 'خزنة كاملة' },
];

const EARN_RATES = [
    { label: 'إجابة صح من أول محاولة', value: '+٤' },
    { label: 'إجابة صح من المحاولة التانية', value: '+٢' },
    { label: 'كل ٣ إجابات صح ورا بعض', value: '+٢' },
    { label: 'تخلص مرحلة', value: '+١٠' },
    { label: 'مرحلة كاملة ٢٠ من ٢٠', value: '+١٥' },
];

const EMPTY_PROGRESS: Progress = { cleared: {}, best: {}, gold: 0 };

function isValid(question: RawQuestion): boolean {
    return Boolean(question && question.q && Array.isArray(question.options) && question.options.length === 4
        && typeof question.answer === 'number' && question.answer >= 0 && question.answer < 4);
}

const STAGES: Stage[] = ((stageData as { stages: Stage[] }).stages ?? []).map((stage) => ({
    ...stage,
    accent: ACCENTS[stage.id],
    questions: (stage.questions ?? []).filter(isValid),
})) as Stage[];

function ar(value: number | string): string {
    return String(value).replace(/[0-9]/g, (d) => DIGITS[Number(d)]);
}

function multiplierOf(streak: number): number {
    return Math.min(3, 1 + 0.5 * (streak - 1));
}

const MULT_LABEL: Record<string, string> = {
    '1': '×١',
    '1.5': '×١٫٥',
    '2': '×٢',
    '2.5': '×٢٫٥',
    '3': '×٣',
};

function multLabel(value: number): string {
    return MULT_LABEL[String(value)] ?? `×${ar(value)}`;
}

function attemptsLabel(count: number): string {
    if (count === 1) return 'محاولة واحدة';
    if (count === 2) return 'محاولتين';
    return `${ar(count)} محاولات`;
}

function starsFor(correct: number, total: number): number {
    if (total === 0) return 0;
    if (correct >= total) return 3;
    if (correct >= Math.ceil(total * 0.8)) return 2;
    if (correct >= Math.ceil(total * 0.6)) return 1;
    return 0;
}

function useSfx() {
    const ctxRef = useRef<AudioContext | null>(null);
    const enabledRef = useRef(false);

    return useMemo(() => {
        const ensure = (): AudioContext | null => {
            if (typeof window === 'undefined') return null;
            const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
            if (!Ctor) return null;
            if (!ctxRef.current) ctxRef.current = new Ctor();
            if (ctxRef.current.state === 'suspended') void ctxRef.current.resume();
            return ctxRef.current;
        };

        const tone = (ctx: AudioContext, freq: number, at: number, dur: number, type: OscillatorType, peak: number) => {
            const start = ctx.currentTime + at;
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = type;
            osc.frequency.setValueAtTime(freq, start);
            gain.gain.setValueAtTime(0.0001, start);
            gain.gain.exponentialRampToValueAtTime(peak, start + 0.015);
            gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.start(start);
            osc.stop(start + dur + 0.03);
        };

        const play = (kind: Sfx) => {
            if (!enabledRef.current) return;
            const ctx = ensure();
            if (!ctx) return;
            if (kind === 'correct') {
                tone(ctx, 659, 0, 0.1, 'sine', 0.1);
                tone(ctx, 988, 0.075, 0.14, 'sine', 0.09);
            } else if (kind === 'wrong') {
                tone(ctx, 196, 0, 0.18, 'sawtooth', 0.06);
                tone(ctx, 147, 0.09, 0.22, 'sawtooth', 0.05);
            } else if (kind === 'tick') {
                tone(ctx, 880, 0, 0.05, 'square', 0.025);
            } else if (kind === 'win') {
                [523, 659, 784, 1047].forEach((f, i) => tone(ctx, f, i * 0.11, 0.22, 'triangle', 0.08));
            } else if (kind === 'lose') {
                [392, 311, 233].forEach((f, i) => tone(ctx, f, i * 0.15, 0.26, 'sine', 0.07));
            } else if (kind === 'coin') {
                tone(ctx, 1047, 0, 0.07, 'triangle', 0.05);
                tone(ctx, 1568, 0.05, 0.1, 'triangle', 0.04);
            } else {
                tone(ctx, 440, 0, 0.04, 'sine', 0.03);
            }
        };

        const setEnabled = (on: boolean) => {
            enabledRef.current = on;
            if (on) ensure();
        };

        return { play, setEnabled };
    }, []);
}

function Stars({ count, big }: { count: number; big?: boolean }) {
    return <span className={big ? 'mwq-stars mwq-stars--big' : 'mwq-stars'} aria-label={`${ar(count)} من ٣ نجوم`}>
        {[0, 1, 2].map((i) => <span key={i} className={i < count ? 'mwq-star mwq-star--on' : 'mwq-star'}>★</span>)}
    </span>;
}

function AdSlot({ kind }: { kind: 'attempt' | 'heart' }) {
    const label = kind === 'attempt' ? 'شوف إعلان وخد محاولة' : 'شوف إعلان وخد قلب';
    return <div className="mwq-ad">
        <button type="button" className="mwq-ad-btn" disabled={!ADS.enabled}>{label}</button>
        <span className="mwq-ad-note">{ADS.enabled ? 'الإعلان بيتم على مسؤولية شبكة الإعلانات.' : 'الإعلان لسه مش متاح: بيتفعّل لما حساب الإعلانات يجهز.'}</span>
    </div>;
}

export function App() {
    const [screen, setScreen] = useState<Screen>('menu');
    const [progress, setProgress, saved] = useLocalState<Progress>('mawara.game.v4', EMPTY_PROGRESS);
    const [sound, setSound, soundSaved] = useLocalState<boolean>('mawara.sound.v4', true);

    const [stageIndex, setStageIndex] = useState(0);
    const [qIndex, setQIndex] = useState(0);
    const startingHearts = Math.max(0, Math.min(HEARTS, typeof progress.hearts === 'number' ? progress.hearts : HEARTS));
    const startingHeartsAt = typeof progress.heartsAt === 'number' ? progress.heartsAt : Date.now();
    const musicRef = useRef<HTMLAudioElement | null>(null);
    const heartsRef = useRef<{ hearts: number; at: number }>({ hearts: startingHearts, at: startingHeartsAt });
    const [hearts, setHearts] = useState(startingHearts);
    const [heartsAt, setHeartsAt] = useState(startingHeartsAt);
    const [now, setNow] = useState(() => Date.now());
    const [points, setPoints] = useState(0);
    const [correctCount, setCorrectCount] = useState(0);
    const [streak, setStreak] = useState(0);
    const [wrongPicks, setWrongPicks] = useState<number[]>([]);
    const [hidden, setHidden] = useState<number[]>([]);
    const [attemptsAllowed, setAttemptsAllowed] = useState(2);
    const [revealed, setRevealed] = useState(false);
    const [solved, setSolved] = useState(false);
    const [timeLeft, setTimeLeft] = useState(SECONDS);
    const [gain, setGain] = useState(0);
    const [roundGold, setRoundGold] = useState(0);
    const [roundOver, setRoundOver] = useState<'cleared' | 'failed' | null>(null);
    const [roundStars, setRoundStars] = useState(0);
    const [roundBest, setRoundBest] = useState(0);
    const [newBest, setNewBest] = useState(false);
    const [helpOpen, setHelpOpen] = useState(false);
    const [pending, setPending] = useState<HelperId | null>(null);
    const [toast, setToast] = useState<string | null>(null);
    const [pop, setPop] = useState<{ id: number; amount: number } | null>(null);

    const popId = useRef(0);
    const toastTimer = useRef<number | null>(null);
    const progressRef = useRef<Progress>(progress);

    const sfx = useSfx();
    const [updateState, setUpdateState] = useState<UpdateState>('idle');
    const [latestVersion, setLatestVersion] = useState<string | null>(null);
    const [downloadPct, setDownloadPct] = useState(0);

    useEffect(() => { progressRef.current = progress; }, [progress]);
    /**
     * القلوب بتتحمّل من التخزين بعد ما يجهز، مش من أول رسم.
     * من غير السطر ده كانت القلوب بترجع ٥ كل مرة اللاعب يفتح اللعبة أو يعمل تحديث للصفحة.
     */
    useEffect(() => {
        if (!saved.ready) return;
        const stored = Math.max(0, Math.min(HEARTS, typeof progress.hearts === 'number' ? progress.hearts : HEARTS));
        const at = typeof progress.heartsAt === 'number' ? progress.heartsAt : Date.now();
        heartsRef.current = { hearts: stored, at };
        setHearts(stored);
        setHeartsAt(at);
        // مرة واحدة لما التخزين يبقى جاهز؛ بعد كده القلب بيتحكم فيه اللعب نفسه.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [saved.ready]);
    useEffect(() => { countOpen(); }, []);
    useEffect(() => {
        if (soundSaved.ready) sfx.setEnabled(Boolean(sound));
    }, [sound, soundSaved.ready, sfx]);

    /** الموسيقى الخلفية: هادية تحت المؤثرات، بتلف، وبتقف لما الصفحة تتخفي. */
    useEffect(() => {
        const audio = musicRef.current;
        if (!audio) return;
        audio.volume = 0.07;
        audio.loop = true;
        if (!sound) {
            audio.pause();
            return;
        }
        let disposed = false;
        const detach = () => {
            window.removeEventListener('pointerdown', tryStart);
            window.removeEventListener('keydown', tryStart);
            window.removeEventListener('touchstart', tryStart);
        };
        const tryStart = () => {
            if (disposed) return;
            const played = audio.play();
            if (played && typeof played.then === 'function') {
                played.then(() => detach()).catch(() => undefined);
            } else {
                detach();
            }
        };
        tryStart();
        window.addEventListener('pointerdown', tryStart);
        window.addEventListener('keydown', tryStart);
        window.addEventListener('touchstart', tryStart);
        return () => {
            disposed = true;
            detach();
        };
    }, [sound]);

    useEffect(() => {
        const onVisibility = () => {
            const audio = musicRef.current;
            if (!audio) return;
            if (document.hidden) {
                audio.pause();
                return;
            }
            if (!sound) return;
            const played = audio.play();
            if (played && typeof played.catch === 'function') played.catch(() => undefined);
        };
        const stop = () => musicRef.current?.pause();
        document.addEventListener('visibilitychange', onVisibility);
        window.addEventListener('pagehide', stop);
        return () => {
            document.removeEventListener('visibilitychange', onVisibility);
            window.removeEventListener('pagehide', stop);
        };
    }, [sound]);

    const stage = STAGES[stageIndex] ?? STAGES[0];
    const questions = stage.questions;
    const question = questions[qIndex];
    const accent = ACCENTS[stage.id] ?? '#d9a94b';
    const gold = progress.gold ?? 0;
    const totalPoints = Object.values(progress.best ?? {}).reduce((sum, value) => sum + (value || 0), 0);
    const clearedCount = STAGES.filter((item) => (progress.cleared?.[item.id] ?? 0) > 0).length;
    const readyStages = STAGES.filter((item) => item.questions.length > 0).length;
    const totalQuestions = STAGES.reduce((sum, item) => sum + item.questions.length, 0);

    const playableIndexes = STAGES.map((item, index) => index).filter((index) => STAGES[index].questions.length > 0);
    const previousPlayable = (index: number) => playableIndexes.filter((item) => item < index).pop();
    const isUnlocked = (index: number) => {
        if (STAGES[index].questions.length === 0) return false;
        const previous = previousPlayable(index);
        if (previous === undefined) return true;
        return (progress.cleared?.[STAGES[previous].id] ?? 0) > 0;
    };
    const unlockHint = (index: number) => {
        const previous = previousPlayable(index);
        return previous === undefined ? '' : `مقفولة: خلّص «${STAGES[previous].title}» الأول`;
    };
    /** لو اللاعب وقف في نص مرحلة، الرقم ده هو السؤال اللي هيكمل منه. */
    const introResumeAt = (() => {
        if ((progress.cleared?.[stage.id] ?? 0) > 0) return 0;
        const savedIndex = progress.at?.[stage.id] ?? 0;
        return Math.min(Math.max(0, savedIndex), Math.max(0, questions.length - 1));
    })();

    const continueIndex = (() => {
        const next = STAGES.findIndex((item) => item.questions.length > 0 && !(progress.cleared?.[item.id] > 0));
        return next === -1 ? 0 : next;
    })();

    const flash = (message: string) => {
        setToast(message);
        if (toastTimer.current) window.clearTimeout(toastTimer.current);
        toastTimer.current = window.setTimeout(() => setToast(null), 2000);
    };

    /**
     * المشاركة: جوه التطبيق بنفتح شيت المشاركة الأصلي عن طريق الجسر،
     * وفي المتصفح بنستخدم مشاركة النظام لو موجودة، وإلا بننسخ اللينك.
     * لو المستخدم قفل الشيت أو حصل خطأ، مفيش أي رسالة — رجوع عادي.
     */
    const share = async (text: string) => {
        sfx.play('tap');
        const native = nativeShare();
        if (native && typeof native.share === 'function') {
            try {
                native.share(text);
                return;
            } catch {
                // بنكمل على مشاركة المتصفح.
            }
        }
        if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
            try {
                await navigator.share({ text });
            } catch {
                // المستخدم قفل الشيت — مفيش حاجة نعملها.
            }
            return;
        }
        try {
            await navigator.clipboard.writeText(text);
            flash('اتنسخ اللينك');
        } catch {
            flash('اتنسخ اللينك');
        }
    };

    const commit = (next: Progress) => {
        progressRef.current = next;
        if (saved.ready) setProgress(next);
    };

    /** آخر سؤال وصل له اللاعب في كل مرحلة، عشان «كمّل من حيث ما وقفت» يرجع لنفس المكان. */
    const savedQuestion = (stageId: string) => Math.max(0, progressRef.current.at?.[stageId] ?? 0);

    const writeSavedQuestion = (stageId: string, index: number) => {
        const current = progressRef.current;
        const at = { ...(current.at ?? {}) };
        if (index <= 0) {
            if (!(stageId in at)) return;
            delete at[stageId];
        } else {
            if (at[stageId] === index) return;
            at[stageId] = index;
        }
        commit({ ...current, at });
    };

    const writeHearts = (nextHearts: number, at: number) => {
        heartsRef.current = { hearts: nextHearts, at };
        setHearts(nextHearts);
        setHeartsAt(at);
        const current = progressRef.current;
        if (current.hearts !== nextHearts || current.heartsAt !== at) {
            commit({ ...current, hearts: nextHearts, heartsAt: at });
        }
    };

    /** Brings the hearts up to date from the saved timestamp, even after the game was closed. */
    const syncHearts = (stamp = Date.now()) => {
        const stored = heartsRef.current;
        const current = Math.max(0, Math.min(HEARTS, stored.hearts));
        if (current >= HEARTS) {
            if (stored.hearts !== HEARTS) writeHearts(HEARTS, stamp);
            return HEARTS;
        }
        const anchor = Math.min(stored.at, stamp);
        const gained = Math.floor((stamp - anchor) / REGEN_MS);
        if (gained <= 0) {
            if (stored.hearts !== current || stored.at !== anchor) writeHearts(current, anchor);
            return current;
        }
        const nextHearts = Math.min(HEARTS, current + gained);
        writeHearts(nextHearts, nextHearts >= HEARTS ? stamp : anchor + gained * REGEN_MS);
        return nextHearts;
    };

    const loseHeart = () => {
        const current = syncHearts();
        if (current <= 0) return;
        writeHearts(current - 1, current >= HEARTS ? Date.now() : heartsRef.current.at);
    };

    const gainHeart = () => {
        const current = syncHearts();
        if (current >= HEARTS) return;
        const nextHearts = current + 1;
        writeHearts(nextHearts, nextHearts >= HEARTS ? Date.now() : heartsRef.current.at);
    };

    const buyHeart = () => {
        if (syncHearts() >= HEARTS) return;
        if (!spendGold(HEART_PRICE)) {
            flash('الذهب مش كفاية.');
            return;
        }
        gainHeart();
        sfx.play('coin');
        flash('رجعلك قلب.');
    };

    const addGold = (amount: number) => {
        if (amount <= 0) return;
        const current = progressRef.current;
        commit({ ...current, gold: (current.gold ?? 0) + amount });
        setRoundGold((value) => value + amount);
        popId.current += 1;
        setPop({ id: popId.current, amount });
        sfx.play('coin');
    };

    const spendGold = (amount: number) => {
        const current = progressRef.current;
        if ((current.gold ?? 0) < amount) return false;
        commit({ ...current, gold: (current.gold ?? 0) - amount });
        return true;
    };

    useEffect(() => {
        const stored = progressRef.current;
        const stamp = Date.now();
        const storedHearts = typeof stored.hearts === 'number' ? stored.hearts : HEARTS;
        const storedAt = typeof stored.heartsAt === 'number' ? stored.heartsAt : stamp;
        heartsRef.current = { hearts: Math.max(0, Math.min(HEARTS, storedHearts)), at: storedAt };
        setHearts(heartsRef.current.hearts);
        setHeartsAt(heartsRef.current.at);
        syncHearts(stamp);
        const id = setInterval(() => {
            const tick = Date.now();
            setNow(tick);
            syncHearts(tick);
        }, 1000);
        const onVisible = () => {
            if (document.hidden) return;
            const tick = Date.now();
            setNow(tick);
            syncHearts(tick);
        };
        document.addEventListener('visibilitychange', onVisible);
        return () => {
            clearInterval(id);
            document.removeEventListener('visibilitychange', onVisible);
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    useEffect(() => {
        if (screen !== 'play' || revealed) return;
        if (timeLeft <= 0) {
            setRevealed(true);
            setSolved(false);
            setStreak(0);
            loseHeart();
            setPending(null);
            sfx.play('wrong');
            return;
        }
        const id = setTimeout(() => {
            setTimeLeft((value) => value - 1);
            if (timeLeft <= 6) sfx.play('tick');
        }, 1000);
        return () => clearTimeout(id);
    }, [screen, revealed, timeLeft, sfx]);

    const openIntro = (index: number) => {
        sfx.play('tap');
        countPlay();
        setStageIndex(index);
        setScreen('intro');
    };

    const startStage = (index: number, fromStart = false) => {
        sfx.play('tap');
        if (syncHearts() <= 0) {
            flash('مفيش قلوب دلوقتي. قلب جاي كمان شوية، أو اجيبه بالذهب.');
            return;
        }
        const target = STAGES[index];
        const alreadyCleared = (progressRef.current.cleared?.[target.id] ?? 0) > 0;
        const resumeAt = fromStart || alreadyCleared ? 0 : Math.min(savedQuestion(target.id), Math.max(0, target.questions.length - 1));
        setStageIndex(index);
        setQIndex(resumeAt);
        setPoints(0);
        setCorrectCount(0);
        setStreak(0);
        setWrongPicks([]);
        setHidden([]);
        setAttemptsAllowed(2);
        setRevealed(false);
        setSolved(false);
        setTimeLeft(SECONDS);
        setGain(0);
        setRoundGold(0);
        setRoundOver(null);
        setRoundStars(0);
        setRoundBest(0);
        setNewBest(false);
        setHelpOpen(false);
        setPending(null);
        setScreen('play');
    };

    const answer = (choice: number) => {
        if (revealed || wrongPicks.includes(choice) || hidden.includes(choice)) return;
        if (choice === question.answer) {
            const attempt = wrongPicks.length + 1;
            const mult = multiplierOf(streak + 1);
            const base = attempt === 1 ? 100 : 50;
            const earned = Math.round((base + Math.max(0, timeLeft) * (attempt === 1 ? 5 : 2)) * mult);
            setStreak(streak + 1);
            setCorrectCount((value) => value + 1);
            setPoints((value) => value + earned);
            setGain(earned);
            setSolved(true);
            setRevealed(true);
            setPending(null);
            const streakGold = (streak + 1) % 3 === 0 ? 2 : 0;
            addGold((attempt === 1 ? 4 : 2) + streakGold);
            sfx.play('correct');
            return;
        }
        const nextWrong = [...wrongPicks, choice];
        setWrongPicks(nextWrong);
        setGain(0);
        if (nextWrong.length >= attemptsAllowed) {
            setStreak(0);
            loseHeart();
            setSolved(false);
            setRevealed(true);
            setPending(null);
            sfx.play('wrong');
        } else {
            sfx.play('wrong');
            flash('غلط. عندك محاولة كمان.');
        }
    };

    const advance = () => {
        if (qIndex + 1 >= questions.length) {
            finishRound('cleared');
            return;
        }
        setQIndex(qIndex + 1);
        writeSavedQuestion(stage.id, qIndex + 1);
        setWrongPicks([]);
        setHidden([]);
        setAttemptsAllowed(2);
        setRevealed(false);
        setSolved(false);
        setTimeLeft(SECONDS);
        setGain(0);
        setHelpOpen(false);
        setPending(null);
    };

    const nextQuestion = () => {
        if (hearts <= 0) {
            finishRound('failed');
            return;
        }
        advance();
    };

    const finishRound = (outcome: 'cleared' | 'failed') => {
        if (outcome === 'cleared') countComplete();
        const stars = outcome === 'cleared' ? starsFor(correctCount, questions.length) : 0;
        const perfect = correctCount >= questions.length && questions.length > 0;
        const bonus = outcome === 'cleared' ? 10 + (perfect ? 15 : 0) : 0;
        const current = progressRef.current;
        const bestBefore = current.best?.[stage.id] ?? 0;
        const at = { ...(current.at ?? {}) };
        if (outcome === 'cleared') delete at[stage.id];
        else at[stage.id] = qIndex;
        const next: Progress = {
            cleared: { ...(current.cleared ?? {}) },
            best: { ...(current.best ?? {}) },
            gold: (current.gold ?? 0) + bonus,
            at,
        };
        if (outcome === 'cleared') next.cleared[stage.id] = Math.max(next.cleared[stage.id] ?? 0, stars);
        next.best[stage.id] = Math.max(bestBefore, points);
        commit(next);
        if (bonus > 0) {
            setRoundGold((value) => value + bonus);
            popId.current += 1;
            setPop({ id: popId.current, amount: bonus });
        }
        setNewBest(points > bestBefore);
        setRoundStars(stars);
        setRoundBest(Math.max(bestBefore, points));
        setRoundOver(outcome);
        setPending(null);
        setHelpOpen(false);
        setScreen('result');
        sfx.play(outcome === 'cleared' ? 'win' : 'lose');
    };

    const buy = (id: HelperId) => {
        const helper = HELPERS.find((item) => item.id === id);
        if (!helper) return;
        if (!spendGold(helper.price)) {
            flash('الذهب مش كفاية.');
            return;
        }
        setPending(null);
        if (id === 'hint') {
            const candidates = question.options
                .map((_, index) => index)
                .filter((index) => index !== question.answer && !wrongPicks.includes(index) && !hidden.includes(index));
            setHidden(candidates.slice(0, 2));
            flash('اتشال اختيارين غلط.');
        } else if (id === 'attempt') {
            setAttemptsAllowed((value) => value + 1);
            flash('بقى عندك محاولة زيادة.');
        } else if (id === 'heart') {
            gainHeart();
            flash('رجعلك قلب.');
        } else {
            flash('عدّينا السؤال.');
            advance();
        }
        sfx.play('coin');
    };

    const helperDisabled = (id: HelperId) => {
        if (id === 'heart') return hearts >= HEARTS;
        if (id === 'hint') return revealed || hidden.length > 0;
        return revealed;
    };

    const goMenu = () => {
        sfx.play('tap');
        setScreen('menu');
    };

    const shareText = roundOver === 'cleared'
        ? `جبت ${ar(roundStars)} نجوم في مرحلة ${stage.title}: ${ar(correctCount)} من ${ar(questions.length)} و${ar(points)} نقطة، في تحدي مصر القديمة - ما وراء الزمن`
        : `خسرت في مرحلة ${stage.title} بعد ${ar(correctCount)} إجابة صح، في تحدي مصر القديمة - ما وراء الزمن`;

    const nextHeartMs = hearts >= HEARTS ? 0 : Math.max(0, heartsAt + REGEN_MS - now);
    const heartClock = `${ar(Math.floor(nextHeartMs / 60000))}:${ar(String(Math.floor((nextHeartMs % 60000) / 1000)).padStart(2, '0'))}`;
    const heartTimer = hearts >= HEARTS ? 'قلوبك كاملة' : `قلب جاي كمان ${heartClock}`;
    /** جوه التطبيق المثبت، التحديث بيتعمل بحزمة جديدة بدل إعادة تحميل الصفحة. */
    const inApp = isStandaloneApp() || Boolean(nativeUpdater());

    /** بيقرا رقم النسخة المنشورة على الموقع، وبيرجّع null لو مش متاح. */
    const readLatestVersion = async (): Promise<{ version: string; code: number | null } | null> => {
        for (const file of VERSION_FILES) {
            try {
                const response = await fetch(`${VERSION_BASE}${file}?t=${Date.now()}`, { cache: 'no-store' });
                if (!response.ok) continue;
                const text = await response.text();
                const match = text.match(/data-version="([^"]+)"/);
                if (match) {
                    const codeMatch = text.match(/data-code="(\d+)"/);
                    return { version: match[1].trim(), code: codeMatch ? Number(codeMatch[1]) : null };
                }
                try {
                    const data = JSON.parse(text) as { version?: string; versionCode?: number };
                    if (typeof data.version === 'string' && data.version.trim()) {
                        return { version: data.version.trim(), code: typeof data.versionCode === 'number' ? data.versionCode : null };
                    }
                } catch {
                    // مش JSON، بنجرّب الملف اللي بعده.
                }
            } catch {
                // مفيش وصول للملف ده، بنجرّب اللي بعده.
            }
        }
        return null;
    };

    /** رقم نسخة التطبيق المثبّت على الجهاز، لو اللعبة شغالة جوه التطبيق. */
    const installedCode = (): number | null => {
        const native = nativeUpdater();
        if (!native || typeof native.versionCode !== 'function') return null;
        try {
            const value = Number(native.versionCode());
            return Number.isFinite(value) && value > 0 ? value : null;
        } catch {
            return null;
        }
    };

    const checkForUpdate = async () => {
        sfx.play('tap');
        setUpdateState('checking');
        setDownloadPct(0);
        const latest = await readLatestVersion();
        if (!latest) {
            setLatestVersion(null);
            setUpdateState('unknown');
            return;
        }
        setLatestVersion(latest.version);
        const current = installedCode();
        const newer = current !== null && latest.code !== null
            ? latest.code > current
            : isNewer(APP_VERSION, latest.version);
        setUpdateState(newer ? 'found' : 'same');
    };

    /** تحديث النسخة اللي في المتصفح: كاش جديد + إعادة تحميل، والتقدم محفوظ في مكانه. */
    const applyUpdate = async () => {
        setUpdateState('updating');
        try {
            if ('caches' in window) {
                const keys = await caches.keys();
                await Promise.all(keys.map((key) => caches.delete(key)));
            }
            if ('serviceWorker' in navigator) {
                const registrations = await navigator.serviceWorker.getRegistrations();
                await Promise.all(registrations.map(async (registration) => {
                    try {
                        await registration.update();
                    } catch {
                        // مفيش نت أو مفيش نسخة جديدة؛ بنكمل بالتحميل العادي.
                    }
                    registration.waiting?.postMessage({ type: 'SKIP_WAITING' });
                }));
            }
        } catch {
            // أي مشكلة هنا مش هتمنع إعادة التحميل.
        }
        window.setTimeout(() => { window.location.reload(); }, 600);
    };

    /** تحديث التطبيق: بنطلب من النسخة المثبتة تنزّل الحزمة الجديدة وتفتح شاشة التثبيت. */
    const startAppUpdate = () => {
        sfx.play('tap');
        setDownloadPct(0);
        setUpdateState('updating');
        const native = nativeUpdater();
        if (native && typeof native.downloadAndInstall === 'function') {
            try {
                native.downloadAndInstall(APP_DOWNLOAD_URL);
                return;
            } catch {
                setUpdateState('failed');
                return;
            }
        }
        // مفيش جسر جوه الصفحة: بنفتح لينك الحزمة والجهاز هو اللي يسأل عن التثبيت.
        try {
            window.open(APP_DOWNLOAD_URL, '_blank', 'noopener');
            setUpdateState('installing');
        } catch {
            setUpdateState('failed');
        }
    };

    /** نسخة التطبيق بتبلّغ اللعبة بحالة التنزيل من خلال الكائن ده. */
    useEffect(() => {
        const hooks = {
            progress: (percent: number) => {
                setDownloadPct(Math.max(0, Math.min(100, Math.round(percent))));
                setUpdateState('updating');
            },
            done: () => setUpdateState('downloaded'),
            failed: () => setUpdateState('failed'),
            installing: () => setUpdateState('installing'),
        };
        (window as unknown as { MawarUpdateHooks?: typeof hooks }).MawarUpdateHooks = hooks;
        return () => {
            delete (window as unknown as { MawarUpdateHooks?: typeof hooks }).MawarUpdateHooks;
        };
    }, []);

    const reloadGame = () => {
        sfx.play('tap');
        window.location.reload();
    };

    const heartsView = <span className="mwq-hearts" aria-label={`القلوب المتبقية ${ar(Math.max(0, hearts))} من ${ar(HEARTS)}`}>
        {Array.from({ length: HEARTS }, (_, i) => <span key={i} className={i < hearts ? 'mwq-heart' : 'mwq-heart mwq-heart--lost'}>♥</span>)}
    </span>;

    const coins = (size?: 'big') => <span className={size === 'big' ? 'mwq-coins mwq-coins--big' : 'mwq-coins'}>
        <span className="mwq-coin" aria-hidden="true">◈</span>
        <span className="mwq-coin-num">{ar(gold)}</span>
        {pop ? <span key={pop.id} className="mwq-coin-pop">+{ar(pop.amount)}</span> : null}
    </span>;

    return <FileCard lang="ar" dir="rtl">
        <audio ref={musicRef} src={THEME_MP3} loop preload="auto" playsInline className="mwq-music" aria-hidden="true" />
        <div className="mwq-app">
            <div hidden dangerouslySetInnerHTML={{ __html: '<!-- Ma Wara al-Zaman — Ancient Egypt Quiz. Author and owner: Belal Kharoba (بلال خروبة). (c) 2026 Belal Kharoba. All rights reserved. -->' }} />
            {toast ? <div className="mwq-toast" role="status">{toast}</div> : null}

            {screen === 'menu' && <section className="mwq-screen" key="menu">
                <div className="mwq-signblock">
                    <p className="mwq-brand">ما وراء الزمن</p>
                    <p className="mwq-creator">بلال خروبة</p>
                    <p className="mwq-signature" dir="ltr">BELAL KHAROBA</p>
                </div>
                <h1 className="mwq-title">تحدي مصر القديمة</h1>
                <figure className="mwq-hero">
                    <img src={hero} alt="الهرم الأكبر في الجيزة" />
                </figure>
                <p className="mwq-lead">{ar(STAGES.length)} مرحلة في أربع أقسام: مصر عبر الزمن، والتاريخ الإسلامي، وتاريخ العالم، وثقف نفسك. محاولتين لكل سؤال، ٥ قلوب بترجع لوحدها كل ساعة، و٢٠ ثانية. وكل إجابة بتجيب ذهب.</p>
                <div className="mwq-stats">
                    <div className="mwq-stat"><span className="mwq-stat-value">{ar(totalPoints)}</span><span className="mwq-stat-label">إجمالي نقاطك</span></div>
                    <div className="mwq-stat"><span className="mwq-stat-value">{ar(clearedCount)} / {ar(STAGES.length)}</span><span className="mwq-stat-label">مراحل خلصتها</span></div>
                    <div className="mwq-stat mwq-stat--gold">{coins('big')}<span className="mwq-stat-label">ذهبك</span></div>
                </div>
                <button type="button" className="mwq-cta" onClick={() => openIntro(continueIndex)}>
                    {clearedCount === 0 ? 'ابدأ اللعب' : 'كمّل من حيث ما وقفت'}
                </button>
                <button type="button" className="mwq-cta mwq-cta--ghost" onClick={() => { sfx.play('tap'); setScreen('map'); }}>خريطة المراحل</button>
                <div className="mwq-menu-row">
                    <button type="button" className="mwq-chip" onClick={() => { sfx.play('tap'); setScreen('shop'); }}>دكان الذهب</button>
                    <button type="button" className={sound ? 'mwq-chip mwq-chip--on' : 'mwq-chip'} onClick={() => { const next = !sound; setSound(next); sfx.setEnabled(next); if (next) sfx.play('tap'); }}>
                        {sound ? 'الصوت مفتوح' : 'الصوت مقفول'}
                    </button>
                </div>
                <button type="button" className="mwq-chip mwq-chip--wide" onClick={() => { sfx.play('tap'); setScreen('howto'); }}>إزاي تلعب</button>
                <button type="button" className="mwq-chip mwq-chip--wide" onClick={() => { sfx.play('tap'); setScreen('episodes'); }}>الحلقات</button>
                <button type="button" className="mwq-chip mwq-chip--wide" onClick={() => void share(GAME_SHARE_TEXT)}>شارك اللعبة</button>
                {!INSIDE_APP && <div className={IS_IOS ? 'mwq-install mwq-install--ios' : 'mwq-install mwq-install--android'}>
                    <a className="mwq-download" href="./apk/mawara-al-zaman.apk" download>
                        <span className="mwq-download-icon" aria-hidden="true">↓</span>
                        <span className="mwq-download-text">
                            <span className="mwq-download-title">تحميل للأندرويد — ملف التطبيق</span>
                            <span className="mwq-download-sub">نسخة الموبايل — تشتغل من غير نت</span>
                        </span>
                    </a>
                    <div className="mwq-ios">
                        <p className="mwq-ios-title">آيفون؟</p>
                        <p className="mwq-ios-text">افتح اللعبة من سفاري، وبعدين زرار المشاركة ← «إضافة إلى الشاشة الرئيسية» — من غير أي ملف.</p>
                    </div>
                    <div className="mwq-steps">
                        <p className="mwq-steps-title">أندرويد — إزاي تسطّب الملف؟</p>
                        <ol className="mwq-steps-list">
                            <li><span className="mwq-step-n">١</span><span>دوس «تحميل للأندرويد».</span></li>
                            <li><span className="mwq-step-n">٢</span><span>استنى التحميل يخلص، وبعدين دوس على الإشعار اللي فوق.</span></li>
                            <li><span className="mwq-step-n">٣</span><span>لو مفيش إشعار: افتح «الملفات» ← «التنزيلات»، دوس على الملف، وبعدين «تثبيت».</span></li>
                        </ol>
                    </div>
                </div>}
                <p className="mwq-about">لعبة «ما وراء الزمن» من إنشاء وملكية بلال خروبة، صاحب السلسلة.</p>
                <p className="mwq-credit">صورة الغلاف من ويكيميديا كومنز، تصوير <bdi>Douwe C. van der Zee</bdi>، رخصة <bdi>CC BY-SA 4.0</bdi></p>
            </section>}

            {screen === 'map' && <section className="mwq-screen" key="map">
                <div className="mwq-top">
                    <span className="mwq-count">خريطة المراحل · {ar(STAGES.length)} مرحلة</span>
                    <span className="mwq-top-right">{coins()}<span className="mwq-score">{ar(totalPoints)} نقطة</span></span>
                </div>
                <p className="mwq-lead mwq-lead--small">{ar(readyStages)} {readyStages >= 3 && readyStages <= 10 ? 'مراحل' : 'مرحلة'} جاهزة للعب و{ar(totalQuestions)} سؤال{readyStages < STAGES.length ? '، والباقي بيتجهز' : ''}. اضغط أي مرحلة تقرأ عنها الأول.</p>
                <div className="mwq-stages">
                    {STAGES.map((item, index) => {
                        const groupTitle = item.group ?? '';
                        const startsGroup = groupTitle !== '' && (index === 0 || (STAGES[index - 1].group ?? '') !== groupTitle);
                        const unlocked = isUnlocked(index);
                        const itemStars = progress.cleared?.[item.id] ?? 0;
                        const best = progress.best?.[item.id] ?? 0;
                        const hasQuestions = item.questions.length > 0;
                        const status = !hasQuestions ? 'الأسئلة لسه بتتجهز' : unlocked ? toArDigits(item.takeaway) : unlockHint(index);
                        return <React.Fragment key={item.id}>
                        {startsGroup && <p className="mwq-group">{toArDigits(groupTitle)}</p>}
                        <button
                            type="button"
                            className={`mwq-stage${unlocked && hasQuestions ? '' : ' mwq-stage--locked'}`}
                            style={{ '--accent': item.accent ?? '#d9a94b' } as React.CSSProperties}
                            onClick={() => openIntro(index)}
                        >
                            {item.image ? <StageArt name={item.image} /> : null}
                            <span className="mwq-stage-num">{ar(index + 1)}</span>
                            <span className="mwq-stage-body">
                                <span className="mwq-stage-name">{toArDigits(item.title)}</span>
                                <span className="mwq-stage-blurb">{status}</span>
                                {best > 0 ? <span className="mwq-stage-best">أحسن نتيجة {ar(best)} نقطة</span> : null}
                            </span>
                            <span className="mwq-stage-side">
                                {hasQuestions ? <Stars count={itemStars} /> : <span className="mwq-lock">قريبًا</span>}
                            </span>
                        </button>
                        </React.Fragment>;
                    })}
                </div>
                <button type="button" className="mwq-cta mwq-cta--ghost" onClick={goMenu}>رجوع</button>
            </section>}

            {screen === 'intro' && <section className="mwq-screen mwq-screen--stage" key={`intro-${stage.id}`} style={{ '--accent': accent } as React.CSSProperties}>
                <div className="mwq-top">
                    <span className="mwq-count">المرحلة {ar(stageIndex + 1)} من {ar(STAGES.length)}</span>
                    <span className="mwq-score">{ar(questions.length)} سؤال</span>
                </div>
                {stage.image ? <StageHero name={stage.image} /> : null}
                <h2 className="mwq-title">{toArDigits(stage.title)}</h2>
                <p className="mwq-lead">{toArDigits(stage.intro)}</p>
                <div className="mwq-introcard">
                    <p className="mwq-introcard-label">الخلاصة</p>
                    <p className="mwq-introcard-text">{toArDigits(stage.takeaway)}</p>
                </div>
                {questions.length === 0 && <p className="mwq-note">أسئلة المرحلة دي لسه بتتجهز ومصادرها بتتراجع. تقدر تقرا عنها دلوقتي وتلعبها أول ما تنزل.</p>}
                {questions.length > 0 && !isUnlocked(stageIndex) && <p className="mwq-note">{unlockHint(stageIndex)} عشان تفتحها.</p>}
                {questions.length > 0 && isUnlocked(stageIndex) && <div className="mwq-introrow">
                    <Stars count={progress.cleared?.[stage.id] ?? 0} />
                    <span className="mwq-stage-best">أحسن نتيجة {ar(progress.best?.[stage.id] ?? 0)} نقطة</span>
                </div>}
                {questions.length > 0 && isUnlocked(stageIndex) && hearts > 0 && <button type="button" className="mwq-cta" onClick={() => startStage(stageIndex)}>{introResumeAt > 0 ? `كمّل من السؤال ${ar(introResumeAt + 1)}` : 'يلا نبدأ'}</button>}
                {questions.length > 0 && isUnlocked(stageIndex) && hearts <= 0 && <p className="mwq-note">مفيش قلوب دلوقتي. {heartTimer}، أو اجيب قلب بالذهب.</p>}
                {questions.length > 0 && isUnlocked(stageIndex) && hearts <= 0 && <button type="button" className="mwq-cta" onClick={buyHeart}>اجيب قلب بـ{ar(HEART_PRICE)} ذهب</button>}
                <button type="button" className="mwq-cta mwq-cta--ghost" onClick={() => { sfx.play('tap'); setScreen('map'); }}>رجوع للمراحل</button>
            </section>}

            {screen === 'play' && question && <section className="mwq-screen mwq-screen--stage" key={`play-${stage.id}-${qIndex}`} style={{ '--accent': accent } as React.CSSProperties}>
                <div className="mwq-top">
                    <span className="mwq-count">{toArDigits(stage.title)}</span>
                    <span className="mwq-heartwrap">
                        {heartsView}
                        {hearts < HEARTS && <span className="mwq-hearttimer">{heartTimer}</span>}
                    </span>
                </div>
                <div className="mwq-metarow">
                    {coins()}
                    <span className="mwq-score">{ar(points)} نقطة</span>
                    <button type="button" className={helpOpen ? 'mwq-helpbtn mwq-helpbtn--on' : 'mwq-helpbtn'} onClick={() => { setHelpOpen(!helpOpen); setPending(null); }}>
                        المساعدات
                    </button>
                </div>
                <div className="mwq-progressrow">
                    <span className="mwq-qcount">{ar(qIndex + 1)} / {ar(questions.length)}</span>
                    <span className="mwq-dots" aria-hidden="true">
                        {questions.map((_, i) => <span key={i} className={i < qIndex ? 'mwq-dot mwq-dot--done' : i === qIndex ? 'mwq-dot mwq-dot--now' : 'mwq-dot'} />)}
                    </span>
                </div>
                <div className="mwq-timerrow">
                    <div className="mwq-timer" aria-hidden="true">
                        <span className={timeLeft <= 5 && !revealed ? 'mwq-timer-fill mwq-timer-fill--low' : 'mwq-timer-fill'} style={{ width: `${Math.max(0, (timeLeft / SECONDS) * 100)}%` }} />
                    </div>
                    <span className={timeLeft <= 5 && !revealed ? 'mwq-clock mwq-clock--low' : 'mwq-clock'}>{ar(Math.max(0, timeLeft))}</span>
                </div>

                {helpOpen && <div className="mwq-helppanel">
                    <p className="mwq-helptitle">تشتري إيه؟</p>
                    {HELPERS.map((helper) => {
                        const disabled = helperDisabled(helper.id);
                        const affordable = gold >= helper.price;
                        return <div key={helper.id} className={disabled ? 'mwq-helper mwq-helper--off' : 'mwq-helper'}>
                            <div className="mwq-helper-text">
                                <span className="mwq-helper-name">{helper.name}</span>
                                <span className="mwq-helper-desc">{helper.desc}</span>
                            </div>
                            {pending === helper.id
                                ? <div className="mwq-confirm">
                                    <span className="mwq-confirm-q">تأكيد؟</span>
                                    <button type="button" className="mwq-mini mwq-mini--buy" onClick={() => buy(helper.id)} disabled={!affordable}>
                                        {affordable ? `${ar(helper.price)} ذهب` : 'الذهب مش كفاية'}
                                    </button>
                                    <button type="button" className="mwq-mini" onClick={() => setPending(null)}>لأ</button>
                                </div>
                                : <button type="button" className="mwq-mini mwq-mini--buy" disabled={disabled} onClick={() => setPending(helper.id)}>
                                    {ar(helper.price)} ◈
                                </button>}
                        </div>;
                    })}
                    <p className="mwq-helper-note">الذهب بيتحسب على طول، ومفيش أي دفع بفلوس حقيقي في نسخة الويب.</p>
                </div>}

                {streak >= 2 && <p className="mwq-streak">متسلسل {ar(streak)} · {multLabel(multiplierOf(streak + 1))} على السؤال الجاي</p>}
                <h2 className="mwq-question">{toArDigits(question.q)}</h2>
                <div className="mwq-options">
                    {question.options.map((option, position) => {
                        const isWrong = wrongPicks.includes(position);
                        const isHidden = hidden.includes(position) && !revealed;
                        const state = revealed
                            ? position === question.answer ? 'right' : isWrong ? 'wrong' : 'dim'
                            : isWrong ? 'wrong' : isHidden ? 'gone' : 'idle';
                        return <button
                            key={option}
                            type="button"
                            className={`mwq-opt mwq-opt--${state}`}
                            onClick={() => answer(position)}
                            disabled={revealed || isWrong || isHidden}
                        >
                            <span className="mwq-letter">{LETTERS[position]}</span>
                            <span className="mwq-opt-text">{toArDigits(option)}</span>
                            {revealed && position === question.answer && <span className="mwq-mark">✓</span>}
                            {isWrong && <span className="mwq-mark">✗</span>}
                        </button>;
                    })}
                </div>
                <p className="mwq-attempts">{revealed ? '' : wrongPicks.length === 0 ? `${attemptsLabel(attemptsAllowed)} للسؤال` : `فاضلك ${attemptsLabel(Math.max(0, attemptsAllowed - wrongPicks.length))}`}</p>
                {revealed && <div className="mwq-feedback" role="status">
                    <p className={solved ? 'mwq-verdict mwq-verdict--right' : 'mwq-verdict mwq-verdict--wrong'}>
                        {solved ? 'صح' : wrongPicks.length >= attemptsAllowed ? 'غلط' : 'الوقت خلص'}
                        {solved && gain > 0 ? <span className="mwq-gain">+{ar(gain)} نقطة</span> : null}
                    </p>
                    <p className="mwq-why">{toArDigits(question.explain)}</p>
                    <SourceList question={question} />
                    {!solved && hearts > 0 && <AdSlot kind="attempt" />}
                    <button type="button" className="mwq-cta" onClick={nextQuestion}>
                        {hearts <= 0 || qIndex + 1 >= questions.length ? 'شوف النتيجة' : 'السؤال اللي بعده'}
                    </button>
                </div>}
                <button type="button" className="mwq-linkbtn" onClick={() => { sfx.play('tap'); setScreen('map'); }}>خروج للمراحل</button>
            </section>}

            {screen === 'result' && <section className="mwq-screen mwq-screen--stage" key="result" style={{ '--accent': accent } as React.CSSProperties}>
                <div className="mwq-signblock">
                    <p className="mwq-brand">ما وراء الزمن</p>
                    <p className="mwq-creator">بلال خروبة</p>
                    <p className="mwq-signature" dir="ltr">BELAL KHAROBA</p>
                </div>
                <h2 className="mwq-title">{roundOver === 'cleared' ? 'خلصت المرحلة' : 'القلوب خلصت'}</h2>
                <p className="mwq-stage-name mwq-stage-name--center">{toArDigits(stage.title)}</p>
                <Stars count={roundStars} big />
                <p className="mwq-scoreline"><span className="mwq-big">{ar(correctCount)}</span><span className="mwq-of">من {ar(questions.length)} صح</span></p>
                <div className="mwq-stats">
                    <div className="mwq-stat"><span className="mwq-stat-value">{ar(points)}</span><span className="mwq-stat-label">نقاط الجولة</span></div>
                    <div className="mwq-stat"><span className="mwq-stat-value">{ar(roundBest)}</span><span className="mwq-stat-label">أحسن نتيجة</span></div>
                    <div className="mwq-stat mwq-stat--gold"><span className="mwq-stat-value">+{ar(roundGold)}</span><span className="mwq-stat-label">ذهب الجولة · رصيدك {ar(gold)}</span></div>
                </div>
                {newBest ? <p className="mwq-record">رقم قياسي جديد</p> : null}
                <p className="mwq-lead">{toArDigits(stage.takeaway)}</p>
                {roundOver === 'failed' && <p className="mwq-note">القلوب بترجع لوحدها بالوقت{hearts < HEARTS ? `: ${heartTimer}` : ''}. وتقدر تجيب قلب بالذهب دلوقتي.</p>}
                {roundOver === 'failed' && hearts <= 0 && <button type="button" className="mwq-cta" onClick={buyHeart}>اجيب قلب بـ{ar(HEART_PRICE)} ذهب</button>}
                {roundOver === 'failed' && <AdSlot kind="heart" />}
                <p className="mwq-sharetext">{shareText}</p>
                <CopyButton text={shareText} label="انسخ نتيجتك" />
                {roundOver === 'cleared' && stageIndex + 1 < STAGES.length && <button type="button" className="mwq-cta" onClick={() => openIntro(stageIndex + 1)}>المرحلة اللي بعدها: {STAGES[stageIndex + 1].title}</button>}
                <button type="button" className={roundOver === 'cleared' ? 'mwq-cta mwq-cta--ghost' : 'mwq-cta'} onClick={() => startStage(stageIndex, true)} disabled={hearts <= 0}>العب المرحلة تاني</button>
                <button type="button" className="mwq-linkbtn" onClick={() => { sfx.play('tap'); setScreen('map'); }}>خريطة المراحل</button>
            </section>}

            {screen === 'shop' && <section className="mwq-screen" key="shop">
                <p className="mwq-brand">ما وراء الزمن</p>
                <h2 className="mwq-title">دكان الذهب</h2>
                <p className="mwq-lead">الذهب بتكسبه وانت بتلعب، وبتشتري بيه مساعدات جوه السؤال نفسه.</p>
                <div className="mwq-balance">{coins('big')}<span className="mwq-balance-label">رصيدك</span></div>

                <div className="mwq-papyrus">
                    <p className="mwq-papyrus-title">بتكسب ذهب إزاي</p>
                    <ul className="mwq-ratelist">
                        {EARN_RATES.map((rate) => <li key={rate.label}><span>{rate.label}</span><span className="mwq-rate">{rate.value}</span></li>)}
                    </ul>
                </div>

                <p className="mwq-shop-title">المساعدات وأسعارها</p>
                <div className="mwq-shophelps">
                    {HELPERS.map((helper) => <div key={helper.id} className="mwq-shophelp">
                        <span className="mwq-helper-name">{helper.name}</span>
                        <span className="mwq-helper-desc">{helper.desc}</span>
                        <span className="mwq-shophelp-price">{ar(helper.price)} ◈</span>
                    </div>)}
                </div>

                <p className="mwq-shop-title">باقات الذهب</p>
                <div className="mwq-packs">
                    {PACKS.map((pack) => <div key={pack.amount} className="mwq-pack">
                        <span className="mwq-pack-tag">{pack.tag}</span>
                        <span className="mwq-pack-amount">{ar(pack.amount)} ◈</span>
                        <span className="mwq-pack-note">هتيجي مع نسخة المتجر</span>
                        <button type="button" className="mwq-mini" disabled>قريبًا</button>
                    </div>)}
                </div>
                <p className="mwq-helper-note">الشراء بفلوس حقيقي مش متاح في نسخة الويب، ومفيش أي دفع بيحصل هنا. الباقات دي هتفتح لما اللعبة تنزل على المتجر.</p>
                <button type="button" className="mwq-cta mwq-cta--ghost" onClick={goMenu}>رجوع</button>
            </section>}

            {screen === 'episodes' && <section className="mwq-screen mwq-screen--episodes" key="episodes">
                <p className="mwq-brand">ما وراء الزمن</p>
                <h2 className="mwq-title">الحلقات</h2>
                <p className="mwq-lead mwq-lead--small">اضغط على أي حلقة تتفرج عليها على فيسبوك.</p>
                <ul className="mwq-episodes">
                    {EPISODES.map((episode) => <li key={episode.url}>
                        <a
                            className="mwq-episode"
                            href={episode.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={() => sfx.play('tap')}
                        >
                            <span className="mwq-episode-label">{episode.kind === 'episode' ? `الحلقة ${ar(episode.number ?? 0)}` : 'سلسلة فرعية'}</span>
                            <span className="mwq-episode-title">{episode.title}</span>
                            <span className="mwq-episode-arrow" aria-hidden="true">‹</span>
                        </a>
                        <button
                            type="button"
                            className="mwq-episode-share"
                            aria-label={`شارك حلقة ${episode.title}`}
                            onClick={() => void share(episodeShareText(episode))}
                        >↗</button>
                    </li>)}
                </ul>
                <button type="button" className="mwq-cta mwq-cta--ghost" onClick={goMenu}>رجوع</button>
            </section>}

            {screen === 'howto' && <section className="mwq-screen" key="howto">
                <p className="mwq-brand">ما وراء الزمن</p>
                <h2 className="mwq-title">إزاي تلعب</h2>
                <ul className="mwq-rules">
                    <li>{ar(STAGES.length)} مرحلة في أربع أقسام: مصر عبر الزمن، والتاريخ الإسلامي، وتاريخ العالم، وثقف نفسك، وكل مرحلة ٢٠ سؤال.</li>
                    <li>قبل كل مرحلة فيه كارت تعريف قصير تقراه الأول.</li>
                    <li>٤ اختيارات لكل سؤال، ومحاولتين. أول غلطة مش بتخسرك قلب، التانية أو انتهاء الوقت بيخسّرك قلب.</li>
                    <li>٢٠ ثانية لكل سؤال. لو الوقت خلص بيتحسب غلط.</li>
                    <li>٥ قلوب. كل قلب بيرجع لوحده كل ساعة، حتى لو اللعبة مقفولة، والعداد اللي فوق بيقول القلب الجاي بعد كام دقيقة.</li>
                    <li>لو القلوب خلصت، تقدر تستنى أو تجيب قلب بالذهب (١٠٠) وتسيب الباقي يرجع بالوقت.</li>
                    <li>الإجابات الصح المتتابعة بتزوّد مضاعف النقاط لحد ٣ أضعاف.</li>
                    <li>كل إجابة صح بتجيب ذهب، وكمان إكمال المرحلة والمرحلة الكاملة.</li>
                    <li>الذهب بيتصرف في المساعدات: مسح اختيارين، محاولة زيادة، قلب زيادة، أو تخطي سؤال.</li>
                    <li>النجوم على حسب الإجابات الصح: ٦٠٪ نجمة، ٨٠٪ نجمتين، والمرحلة كاملة ٣ نجوم.</li>
                </ul>
                <p className="mwq-lead">نقاطك وذهبك وأحسن نتيجة ونجومك محفوظين على جهازك، وترجع تلاقيهم لما تفتح اللعبة تاني.</p>
                <div className="mwq-update">
                    <p className="mwq-update-title">تحديث اللعبة</p>
                    <p className="mwq-update-note">نسختك الحالية: <bdi>{APP_VERSION}</bdi></p>
                    {updateState === 'idle' && <button type="button" className="mwq-chip" onClick={() => void checkForUpdate()}>دوّر على تحديث</button>}
                    {updateState === 'checking' && <p className="mwq-update-note"><span className="mwq-spinner" aria-hidden="true" /> بندوّر على تحديث…</p>}
                    {updateState === 'same' && <p className="mwq-update-ok">انت على آخر نسخة.</p>}
                    {updateState === 'unknown' && <>
                        <p className="mwq-update-note">التحديث التلقائي مش متاح من هنا. اضغط «إعادة تحميل» عشان تفتح أحدث نسخة — تقدمك ونجومك وذهبك هيفضلوا زي ما هم.</p>
                        <button type="button" className="mwq-chip" onClick={reloadGame}>إعادة تحميل اللعبة</button>
                    </>}
                    {updateState === 'found' && <>
                        <p className="mwq-update-ok">فيه نسخة أحدث{latestVersion ? <> (<bdi>{latestVersion}</bdi>)</> : null}.</p>
                        {inApp
                            ? <>
                                <p className="mwq-update-note">هننزّل النسخة الجديدة ونفتح شاشة التثبيت. تقدمك ونجومك وذهبك محفوظين، وهترجع لنفس السؤال لو كنت وقفت في نص مرحلة.</p>
                                <button type="button" className="mwq-cta" onClick={startAppUpdate}>نزّل وثبّت التحديث</button>
                            </>
                            : <>
                                <p className="mwq-update-note">هنحدّث اللعبة. تقدمك ونجومك وذهبك محفوظين، وهترجع لنفس السؤال لو كنت وقفت في نص مرحلة.</p>
                                <button type="button" className="mwq-cta" onClick={() => void applyUpdate()}>حدّث دلوقتي</button>
                                <button type="button" className="mwq-cta mwq-cta--ghost" onClick={() => setUpdateState('idle')}>مش دلوقتي</button>
                            </>}
                    </>}
                    {updateState === 'updating' && <>
                        <p className="mwq-update-note"><span className="mwq-spinner" aria-hidden="true" /> {inApp ? 'بينزّل النسخة الجديدة…' : 'بينزّل…'}{inApp && downloadPct > 0 ? <> <bdi>{ar(downloadPct)}٪</bdi></> : null}</p>
                        {inApp && downloadPct > 0 && <span className="mwq-progress"><span className="mwq-progress-fill" style={{ width: `${downloadPct}%` }} /></span>}
                    </>}
                    {updateState === 'installing' && <p className="mwq-update-note">فتحنا شاشة التثبيت. كمّل التثبيت من عندك — تقدمك هيفضل زي ما هو.</p>}
                    {updateState === 'downloaded' && <p className="mwq-update-ok">التنزيل خلص. كمّل التثبيت من شاشة الجهاز، وتقدمك هيفضل زي ما هو.</p>}
                    {updateState === 'failed' && <>
                        <p className="mwq-update-note">معرفناش ننزّل التحديث. اتأكد من النت وجرّب تاني.</p>
                        <button type="button" className="mwq-chip" onClick={startAppUpdate}>جرّب تاني</button>
                    </>}
                </div>
                <p className="mwq-about">لعبة «ما وراء الزمن» من إنشاء وملكية بلال خروبة، صاحب السلسلة.</p>
                <p className="mwq-privacy">اللعبة بتسجّل عدد مرات الفتح وبدء اللعب وإكمال المراحل عند خدمة عدّ خارجية، من غير أي بيانات شخصية: مفيش اسم ولا إيميل ولا رقم، ومفيش تتبّع ليك ولا إعلانات. اللعب نفسه شغال من غير نت بعد أول فتح.</p>
                <p className="mwq-version">نسخة الأسئلة {toArDigits(String(CONTENT_VERSION))} — آخر مراجعة: ديسمبر ٢٠٢٦</p>
                <button type="button" className="mwq-cta mwq-cta--ghost" onClick={goMenu}>رجوع</button>
            </section>}

            {screen === 'menu' && <div className="mwq-follow">
                <p className="mwq-follow-line">حلقة جديدة كل يوم</p>
                <p className="mwq-follow-sub">تابع الصفحة</p>
            </div>}

            <footer className="mwq-footer">
                <span className="mwq-footer-mark" aria-hidden="true">◆</span>
                <span>© 2026 بلال خروبة - كل الحقوق محفوظة</span>
                <span className="mwq-footer-mark" aria-hidden="true">◆</span>
            </footer>
        </div>
    </FileCard>;
}
