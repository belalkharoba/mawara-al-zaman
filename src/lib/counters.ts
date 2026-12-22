/**
 * عدّادات خفيفة (abacus.jasoncameron.dev) — فتح اللعبة، بداية اللعب، وإكمال مرحلة.
 * كل نداء معزول في try/catch ومش بيتستنى: لو الخدمة وقعت أو النت قطع،
 * اللعبة بتكمل عادي ومفيش أي إيرور بيظهر للاعب.
 */

const BASE = 'https://abacus.jasoncameron.dev/hit/mawarazaman-live2';

const fired = new Set<string>();

function hit(name: 'open' | 'play' | 'complete') {
    try {
        if (typeof fetch !== 'function') return;
        void fetch(`${BASE}/${name}`, {
            mode: 'no-cors',
            cache: 'no-store',
            credentials: 'omit',
            keepalive: true,
        }).catch(() => undefined);
    } catch {
        /* العدّاد عمره ما يعطّل اللعبة */
    }
}

/** أول تحميل للصفحة. */
export function countOpen() {
    hit('open');
}

/** أول ضغطة على مرحلة في الجلسة (مرة واحدة بس). */
export function countPlay() {
    if (fired.has('play')) return;
    fired.add('play');
    hit('play');
}

/** إكمال مرحلة. */
export function countComplete() {
    hit('complete');
}
