/**
 * اكتشف الحضارة — ديمو غير رسمي: لعبة أسئلة ببراند المتحف القومي للحضارة المصرية.
 * محرك اللعبة من مشروع «ما وراء الزمن» — بلال خروبة (c) ٢٠٢٦.
 * كل الأسئلة ليها مصدر مكتوب معاها، والمصادر في آخر كل سؤال.
 */
import React, { useEffect, useMemo, useState } from 'react';
import stageData from './stages.json';
import hero from './photos/nmec-hero.jpg';

type Screen = 'menu' | 'map' | 'intro' | 'play' | 'result' | 'howto';
type SourceKind = 'primary' | 'study' | 'museum' | 'encyclopedia';
type QSource = { kind?: SourceKind; label: string; url?: string };
type Question = { q: string; options: string[]; answer: number; explain: string; sources?: QSource[] };
type Stage = { id: string; title: string; accent?: string; intro: string; takeaway: string; questions: Question[] };
type Progress = { cleared: Record<string, number>; best: Record<string, number>; gold: number };

const STAGES = (stageData as { stages: Stage[] }).stages;
const SECONDS = 20;
const HEARTS = 5;
const ATTEMPTS = 2;
const LETTERS = ['أ', 'ب', 'ج', 'د'];
const AR_DIGITS = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
const STORE_KEY = 'nmec-demo.progress.v1';

const ar = (value: number | string) => String(value).replace(/[0-9]/g, (d) => AR_DIGITS[Number(d)]);
const toArDigits = (text: string) => text.replace(/[0-9]/g, (d) => AR_DIGITS[Number(d)]);

const SOURCE_KIND_LABEL: Record<SourceKind, string> = {
    primary: 'مصدر أولي',
    museum: 'متحف / جهة رسمية',
    study: 'دراسة أو تقرير',
    encyclopedia: 'موسوعة',
};

const EMPTY_PROGRESS: Progress = { cleared: {}, best: {}, gold: 0 };

function readProgress(): Progress {
    try {
        const raw = window.localStorage.getItem(STORE_KEY);
        if (!raw) return EMPTY_PROGRESS;
        const parsed = JSON.parse(raw) as Progress;
        return {
            cleared: parsed.cleared ?? {},
            best: parsed.best ?? {},
            gold: Number(parsed.gold) || 0,
        };
    } catch {
        return EMPTY_PROGRESS;
    }
}

function saveProgress(progress: Progress) {
    try {
        window.localStorage.setItem(STORE_KEY, JSON.stringify(progress));
    } catch {
        /* التخزين مقفول — اللعبة بتكمل عادي */
    }
}

function starsFor(correct: number, total: number): number {
    if (total === 0) return 0;
    const ratio = correct / total;
    if (ratio >= 0.9) return 3;
    if (ratio >= 0.7) return 2;
    if (ratio >= 0.5) return 1;
    return 0;
}

function Stars({ count, big }: { count: number; big?: boolean }) {
    return <span className={big ? 'mwq-stars mwq-stars--big' : 'mwq-stars'} aria-label={`${ar(count)} من ٣ نجوم`}>
        {[0, 1, 2].map((i) => <span key={i} className={i < count ? 'mwq-star mwq-star--on' : 'mwq-star'}>★</span>)}
    </span>;
}

function SourceList({ question }: { question: Question }) {
    const list = question.sources ?? [];
    if (!list.length) return null;
    return <div className="mwq-sources">
        <p className="mwq-sources-title">المصدر</p>
        <ul className="mwq-sources-list">
            {list.map((item, index) => <li className="mwq-source" key={index}>
                {item.kind ? <span className={`mwq-srckind mwq-srckind--${item.kind}`}>{SOURCE_KIND_LABEL[item.kind]}</span> : null}
                <span className="mwq-source-label" dir="auto">{toArDigits(item.label)}</span>
                {item.url ? <a className="mwq-srclink mwq-srclink--inline" href={item.url} target="_blank" rel="noreferrer">افتح المصدر ↗</a> : null}
            </li>)}
        </ul>
    </div>;
}

export function App() {
    const [screen, setScreen] = useState<Screen>('menu');
    const [progress, setProgress] = useState<Progress>(() => readProgress());
    const [stageIndex, setStageIndex] = useState(0);
    const [qIndex, setQIndex] = useState(0);
    const [hearts, setHearts] = useState(HEARTS);
    const [points, setPoints] = useState(0);
    const [gold, setGold] = useState(0);
    const [correct, setCorrect] = useState(0);
    const [streak, setStreak] = useState(0);
    const [picked, setPicked] = useState<number[]>([]);
    const [revealed, setRevealed] = useState(false);
    const [solved, setSolved] = useState(false);
    const [gain, setGain] = useState(0);
    const [timeLeft, setTimeLeft] = useState(SECONDS);
    const [over, setOver] = useState<'cleared' | 'failed' | null>(null);
    const [stars, setStars] = useState(0);
    const [bestRound, setBestRound] = useState(0);

    const stage = STAGES[stageIndex] ?? STAGES[0];
    const questions = stage.questions;
    const question = questions[qIndex];
    const accent = stage.accent ?? '#ebc04f';

    const totalQuestions = useMemo(() => STAGES.reduce((sum, item) => sum + item.questions.length, 0), []);
    const totalPoints = useMemo(() => Object.values(progress.best).reduce((sum, value) => sum + value, 0), [progress]);
    const clearedCount = useMemo(() => STAGES.filter((item) => (progress.cleared[item.id] ?? 0) > 0).length, [progress]);
    const continueIndex = useMemo(() => {
        const next = STAGES.findIndex((item) => (progress.cleared[item.id] ?? 0) === 0);
        return next === -1 ? 0 : next;
    }, [progress]);

    useEffect(() => { saveProgress(progress); }, [progress]);

    /** المؤقت: بيقف أول ما السؤال يتكشف. */
    useEffect(() => {
        if (screen !== 'play' || revealed) return;
        if (timeLeft <= 0) {
            setRevealed(true);
            setSolved(false);
            setGain(0);
            setStreak(0);
            setHearts((value) => Math.max(0, value - 1));
            return;
        }
        const timer = window.setTimeout(() => setTimeLeft((value) => value - 1), 1000);
        return () => window.clearTimeout(timer);
    }, [screen, revealed, timeLeft]);

    const openIntro = (index: number) => {
        setStageIndex(index);
        setScreen('intro');
    };

    const startStage = (index: number) => {
        setStageIndex(index);
        setQIndex(0);
        setHearts(HEARTS);
        setPoints(0);
        setGold(0);
        setCorrect(0);
        setStreak(0);
        setPicked([]);
        setRevealed(false);
        setSolved(false);
        setGain(0);
        setTimeLeft(SECONDS);
        setOver(null);
        setScreen('play');
    };

    const answer = (position: number) => {
        if (revealed) return;
        if (position === question.answer) {
            const base = picked.length === 0 ? 4 : 2;
            const bonus = streak >= 2 ? 2 : 0;
            setGain(base + bonus);
            setPoints((value) => value + base + bonus);
            setGold((value) => value + base + bonus);
            setCorrect((value) => value + 1);
            setStreak((value) => value + 1);
            setSolved(true);
            setRevealed(true);
            return;
        }
        const next = [...picked, position];
        setPicked(next);
        setStreak(0);
        setHearts((value) => Math.max(0, value - 1));
        if (next.length >= ATTEMPTS) {
            setSolved(false);
            setGain(0);
            setRevealed(true);
        }
    };

    const finishRound = () => {
        const roundStars = starsFor(correct, questions.length);
        setStars(roundStars);
        setBestRound(Math.max(progress.best[stage.id] ?? 0, points));
        setOver(hearts > 0 ? 'cleared' : 'failed');
        setProgress((current) => ({
            cleared: { ...current.cleared, [stage.id]: Math.max(current.cleared[stage.id] ?? 0, roundStars) },
            best: { ...current.best, [stage.id]: Math.max(current.best[stage.id] ?? 0, points) },
            gold: current.gold + gold,
        }));
        setScreen('result');
    };

    const nextQuestion = () => {
        if (hearts <= 0 || qIndex + 1 >= questions.length) {
            finishRound();
            return;
        }
        setQIndex((value) => value + 1);
        setPicked([]);
        setRevealed(false);
        setSolved(false);
        setGain(0);
        setTimeLeft(SECONDS);
    };

    const resetProgress = () => {
        setProgress(EMPTY_PROGRESS);
        setStageIndex(0);
    };

    const heartsView = <span className="mwq-hearts" aria-hidden="true">
        {Array.from({ length: HEARTS }, (_, index) => <span key={index} className={index < hearts ? 'mwq-heart' : 'mwq-heart mwq-heart--lost'}>♥</span>)}
    </span>;

    const coins = (big?: boolean) => <span className={big ? 'mwq-coins mwq-coins--big' : 'mwq-coins'}>
        <span className="mwq-coin" aria-hidden="true">◈</span>{ar(gold)}
    </span>;

    return <div className="file-card" lang="ar" dir="rtl">
        <div className="mwq-app">
            {screen === 'menu' && <section className="mwq-screen" key="menu">
                <div className="mwq-signblock">
                    <p className="mwq-brand">اكتشف الحضارة</p>
                    <p className="mwq-creator">المتحف القومي للحضارة المصرية</p>
                    <p className="mwq-signature" dir="ltr">NMEC · DEMO</p>
                </div>
                <h1 className="mwq-title">تحدي الحضارة المصرية</h1>
                <figure className="mwq-hero">
                    <img src={hero} alt="قاعة العرض المركزية بالمتحف القومي للحضارة المصرية" />
                </figure>
                <p className="mwq-lead">{ar(STAGES.length)} مراحل و{ar(totalQuestions)} سؤال عن متحف الحضارة: حكايته، ومبناه، والموكب الذهبي، وقاعة المومياوات الملكية. محاولتين لكل سؤال، ٥ قلوب، و٢٠ ثانية — وكل إجابة صح بتجيب نقاط وذهب.</p>
                <div className="mwq-stats">
                    <div className="mwq-stat"><span className="mwq-stat-value">{ar(totalPoints)}</span><span className="mwq-stat-label">إجمالي نقاطك</span></div>
                    <div className="mwq-stat"><span className="mwq-stat-value">{ar(clearedCount)} من {ar(STAGES.length)}</span><span className="mwq-stat-label">مراحل خلصتها</span></div>
                    <div className="mwq-stat mwq-stat--gold">{coins(true)}<span className="mwq-stat-label">ذهبك</span></div>
                </div>
                <button type="button" className="mwq-cta" onClick={() => openIntro(continueIndex)}>
                    {clearedCount === 0 ? 'ابدأ اللعب' : 'كمّل من حيث ما وقفت'}
                </button>
                <button type="button" className="mwq-cta mwq-cta--ghost" onClick={() => setScreen('map')}>خريطة المراحل</button>
                <div className="mwq-menu-row">
                    <button type="button" className="mwq-chip" onClick={() => setScreen('howto')}>إزاي تلعب</button>
                    <button type="button" className="mwq-chip" onClick={resetProgress}>ابدأ من الأول</button>
                </div>
                <p className="mwq-about">ديمو غير رسمي — من إعداد بلال خروبة. اللعبة مش تابعة للمتحف ولا لوزارة السياحة والآثار.</p>
                <p className="mwq-credit">صورة الغلاف: قاعة العرض المركزية بالمتحف — تصوير <bdi>Nabbegat</bdi>، رخصة <bdi>CC BY 4.0</bdi>، من ويكيميديا كومنز.</p>
            </section>}

            {screen === 'map' && <section className="mwq-screen" key="map">
                <div className="mwq-top">
                    <span className="mwq-count">خريطة المراحل · {ar(STAGES.length)} مراحل</span>
                    <span className="mwq-top-right">{coins()}<span className="mwq-score">{ar(totalPoints)} نقطة</span></span>
                </div>
                <p className="mwq-lead mwq-lead--small">{ar(totalQuestions)} سؤال عن متحف الحضارة، كل سؤال ليه مصدره. اضغط أي مرحلة تقرا عنها الأول.</p>
                <div className="mwq-stages">
                    {STAGES.map((item, index) => <button
                        key={item.id}
                        type="button"
                        className="mwq-stage"
                        style={{ '--accent': item.accent ?? '#ebc04f' } as React.CSSProperties}
                        onClick={() => openIntro(index)}
                    >
                        <span className="mwq-stage-num">{ar(index + 1)}</span>
                        <span className="mwq-stage-body">
                            <span className="mwq-stage-name">{toArDigits(item.title)}</span>
                            <span className="mwq-stage-blurb">{toArDigits(item.takeaway)}</span>
                        </span>
                        <span className="mwq-stage-side">
                            <Stars count={progress.cleared[item.id] ?? 0} />
                        </span>
                    </button>)}
                </div>
                <button type="button" className="mwq-cta mwq-cta--ghost" onClick={() => setScreen('menu')}>رجوع</button>
            </section>}

            {screen === 'intro' && <section className="mwq-screen mwq-screen--stage" key={`intro-${stage.id}`} style={{ '--accent': accent } as React.CSSProperties}>
                <div className="mwq-top">
                    <span className="mwq-count">المرحلة {ar(stageIndex + 1)} من {ar(STAGES.length)}</span>
                    <span className="mwq-score">{ar(questions.length)} أسئلة</span>
                </div>
                <h2 className="mwq-title">{toArDigits(stage.title)}</h2>
                <p className="mwq-lead">{toArDigits(stage.intro)}</p>
                <div className="mwq-introcard">
                    <p className="mwq-introcard-label">الخلاصة</p>
                    <p className="mwq-introcard-text">{toArDigits(stage.takeaway)}</p>
                </div>
                <div className="mwq-introrow">
                    <Stars count={progress.cleared[stage.id] ?? 0} />
                    <span className="mwq-stage-best">أحسن نتيجة {ar(progress.best[stage.id] ?? 0)} نقطة</span>
                </div>
                <button type="button" className="mwq-cta" onClick={() => startStage(stageIndex)}>يلا نبدأ</button>
                <button type="button" className="mwq-cta mwq-cta--ghost" onClick={() => setScreen('map')}>رجوع للمراحل</button>
            </section>}

            {screen === 'play' && question && <section className="mwq-screen mwq-screen--stage" key={`play-${stage.id}-${qIndex}`} style={{ '--accent': accent } as React.CSSProperties}>
                <div className="mwq-top">
                    <span className="mwq-count">{toArDigits(stage.title)}</span>
                    <span className="mwq-heartwrap">{heartsView}</span>
                </div>
                <div className="mwq-metarow">
                    {coins()}
                    <span className="mwq-score">{ar(points)} نقطة</span>
                </div>
                <div className="mwq-progressrow">
                    <span className="mwq-qcount">السؤال {ar(qIndex + 1)} من {ar(questions.length)}</span>
                    <span className="mwq-dots" aria-hidden="true">
                        {questions.map((_, index) => <span key={index} className={index < qIndex ? 'mwq-dot mwq-dot--done' : index === qIndex ? 'mwq-dot mwq-dot--now' : 'mwq-dot'} />)}
                    </span>
                </div>
                <div className="mwq-timerrow">
                    <div className="mwq-timer" aria-hidden="true">
                        <span className={timeLeft <= 5 && !revealed ? 'mwq-timer-fill mwq-timer-fill--low' : 'mwq-timer-fill'} style={{ width: `${Math.max(0, (timeLeft / SECONDS) * 100)}%` }} />
                    </div>
                    <span className={timeLeft <= 5 && !revealed ? 'mwq-clock mwq-clock--low' : 'mwq-clock'}>{ar(Math.max(0, timeLeft))}</span>
                </div>
                {streak >= 2 && <p className="mwq-streak">متسلسل {ar(streak)} · ×٢ على السؤال الجاي</p>}
                <h2 className="mwq-question">{toArDigits(question.q)}</h2>
                <div className="mwq-options">
                    {question.options.map((option, position) => {
                        const isWrong = picked.includes(position);
                        const state = revealed
                            ? position === question.answer ? 'right' : isWrong ? 'wrong' : 'dim'
                            : isWrong ? 'wrong' : 'idle';
                        return <button
                            key={option}
                            type="button"
                            className={`mwq-opt mwq-opt--${state}`}
                            onClick={() => answer(position)}
                            disabled={revealed || isWrong}
                        >
                            <span className="mwq-letter">{LETTERS[position]}</span>
                            <span className="mwq-opt-text">{toArDigits(option)}</span>
                            {revealed && position === question.answer && <span className="mwq-mark">✓</span>}
                            {isWrong && <span className="mwq-mark">✗</span>}
                        </button>;
                    })}
                </div>
                <p className="mwq-attempts">{revealed ? '' : picked.length === 0 ? 'محاولتين للسؤال' : 'فاضلك محاولة واحدة'}</p>
                {revealed && <div className="mwq-feedback" role="status">
                    <p className={solved ? 'mwq-verdict mwq-verdict--right' : 'mwq-verdict mwq-verdict--wrong'}>
                        {solved ? 'صح' : picked.length >= ATTEMPTS ? 'غلط' : 'الوقت خلص'}
                        {solved && gain > 0 ? <span className="mwq-gain">+{ar(gain)} نقطة</span> : null}
                    </p>
                    <p className="mwq-why">{toArDigits(question.explain)}</p>
                    <SourceList question={question} />
                    <button type="button" className="mwq-cta" onClick={nextQuestion}>
                        {hearts <= 0 || qIndex + 1 >= questions.length ? 'شوف النتيجة' : 'السؤال اللي بعده'}
                    </button>
                </div>}
                <button type="button" className="mwq-linkbtn" onClick={() => setScreen('map')}>خروج للمراحل</button>
            </section>}

            {screen === 'result' && <section className="mwq-screen mwq-screen--stage" key="result" style={{ '--accent': accent } as React.CSSProperties}>
                <div className="mwq-signblock">
                    <p className="mwq-brand">اكتشف الحضارة</p>
                    <p className="mwq-creator">المتحف القومي للحضارة المصرية</p>
                    <p className="mwq-signature" dir="ltr">NMEC · DEMO</p>
                </div>
                <h2 className="mwq-title">{over === 'cleared' ? 'خلصت المرحلة' : 'القلوب خلصت'}</h2>
                <p className="mwq-stage-name mwq-stage-name--center">{toArDigits(stage.title)}</p>
                <Stars count={stars} big />
                <p className="mwq-scoreline"><span className="mwq-big">{ar(correct)}</span><span className="mwq-of">من {ar(questions.length)} صح</span></p>
                <div className="mwq-stats">
                    <div className="mwq-stat"><span className="mwq-stat-value">{ar(points)}</span><span className="mwq-stat-label">نقاط الجولة</span></div>
                    <div className="mwq-stat"><span className="mwq-stat-value">{ar(bestRound)}</span><span className="mwq-stat-label">أحسن نتيجة</span></div>
                    <div className="mwq-stat mwq-stat--gold"><span className="mwq-stat-value">+{ar(gold)}</span><span className="mwq-stat-label">ذهب الجولة</span></div>
                </div>
                <p className="mwq-lead">{toArDigits(stage.takeaway)}</p>
                {over === 'cleared' && stageIndex + 1 < STAGES.length && <button type="button" className="mwq-cta" onClick={() => openIntro(stageIndex + 1)}>المرحلة اللي بعدها: {STAGES[stageIndex + 1].title}</button>}
                <button type="button" className={over === 'cleared' ? 'mwq-cta mwq-cta--ghost' : 'mwq-cta'} onClick={() => startStage(stageIndex)}>العب المرحلة تاني</button>
                <button type="button" className="mwq-linkbtn" onClick={() => setScreen('map')}>خريطة المراحل</button>
                <p className="mwq-about">ديمو غير رسمي — من إعداد بلال خروبة.</p>
            </section>}

            {screen === 'howto' && <section className="mwq-screen" key="howto">
                <p className="mwq-brand">اكتشف الحضارة</p>
                <h2 className="mwq-title">إزاي تلعب</h2>
                <ul className="mwq-rules">
                    <li>كل مرحلة ٥ أسئلة عن المتحف، وكل سؤال ٣ اختيارات.</li>
                    <li>عندك محاولتين لكل سؤال، و٥ قلوب للمرحلة كلها.</li>
                    <li>٢٠ ثانية لكل سؤال — الوقت اللي يخلص بياخد قلب.</li>
                    <li>الإجابة الصح من أول محاولة بـ٤ نقاط، ومن التانية بـ٢.</li>
                    <li>٣ إجابات صح ورا بعض بتديك نقطتين زيادة على السؤال اللي بعده.</li>
                    <li>تحت كل سؤال المصدر اللي المعلومة متأكدة منه.</li>
                </ul>
                <p className="mwq-about">ديمو غير رسمي — من إعداد بلال خروبة. اللعبة مش تابعة للمتحف ولا لوزارة السياحة والآثار.</p>
                <button type="button" className="mwq-cta mwq-cta--ghost" onClick={() => setScreen('menu')}>رجوع</button>
            </section>}

            <footer className="mwq-footer">
                <span className="mwq-footer-mark" aria-hidden="true">◆</span>
                <span>ديمو غير رسمي — من إعداد بلال خروبة</span>
                <span className="mwq-footer-mark" aria-hidden="true">◆</span>
            </footer>
        </div>
    </div>;
}
