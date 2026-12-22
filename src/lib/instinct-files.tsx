// بدائل محلية للمكوّنات اللي اللعبة بتستخدمها على منصة النشر، عشان المشروع يشتغل لوحده على أي استضافة.
import React, { useCallback, useEffect, useRef, useState } from 'react';

/**
 * تخزين محلي على الجهاز (نقاط، ذهب، قلوب، صوت، آخر سؤال).
 * الترتيب: localStorage، ولو المتصفح قافله (زي الصفحات المتأمّنة أو iframe من غير
 * allow-same-origin) بنستخدم window.name، اللي بيفضل موجود في نفس التاب حتى بعد
 * إعادة تحميل الصفحة. ولو الاتنين قافلين، اللعبة بتكمل في الذاكرة عادي.
 */
const NAME_PREFIX = 'mawara-store:';

function readNameStore(): Record<string, string> {
    try {
        const raw = window.name;
        if (!raw || raw.indexOf(NAME_PREFIX) !== 0) return {};
        const parsed = JSON.parse(raw.slice(NAME_PREFIX.length));
        return parsed && typeof parsed === 'object' ? parsed as Record<string, string> : {};
    } catch {
        return {};
    }
}

function writeNameStore(key: string, json: string) {
    try {
        const all = readNameStore();
        all[key] = json;
        window.name = NAME_PREFIX + JSON.stringify(all);
    } catch {
        // مفيش تخزين متاح خالص؛ مش مشكلة.
    }
}

export function useLocalState<T>(key: string, initial: T): [T, (value: T) => void, { ready: boolean }] {
    const [value, setValue] = useState<T>(initial);
    const [ready, setReady] = useState(false);

    useEffect(() => {
        let raw: string | null = null;
        try {
            raw = window.localStorage.getItem(key);
        } catch {
            raw = null;
        }
        if (raw == null) raw = readNameStore()[key] ?? null;
        if (raw != null) {
            try {
                setValue(JSON.parse(raw) as T);
            } catch {
                // قيمة قديمة تالفة: بنبدأ من الأول.
            }
        }
        setReady(true);
    }, [key]);

    const set = useCallback((next: T) => {
        setValue(next);
        const json = JSON.stringify(next);
        try {
            window.localStorage.setItem(key, json);
        } catch {
            // التخزين مقفول؛ بنستخدم window.name تحت.
        }
        writeNameStore(key, json);
    }, [key]);

    return [value, set, { ready }];
}

/** إطار الصفحة الأساسي. */
export function FileCard({ children, lang, dir }: { children: React.ReactNode; lang?: string; dir?: 'rtl' | 'ltr' }) {
    return <div className="file-card" lang={lang} dir={dir}>{children}</div>;
}

/** زرار نسخ النتيجة. */
export function CopyButton({ text, label }: { text: string; label: string }) {
    const [copied, setCopied] = useState(false);
    const timer = useRef<number | null>(null);

    const copy = async () => {
        try {
            if (navigator.clipboard && navigator.clipboard.writeText) {
                await navigator.clipboard.writeText(text);
            } else {
                const area = document.createElement('textarea');
                area.value = text;
                document.body.appendChild(area);
                area.select();
                document.execCommand('copy');
                area.remove();
            }
            setCopied(true);
            if (timer.current) window.clearTimeout(timer.current);
            timer.current = window.setTimeout(() => setCopied(false), 1800);
        } catch {
            setCopied(false);
        }
    };

    return <button type="button" className="mwq-cta mwq-cta--ghost" onClick={copy}>{copied ? 'تم النسخ' : label}</button>;
}

/** إطار التوجيه: صفحة واحدة هنا، فالمكوّن بيمرّر الأبناء زي ما هم. */
export function FileRouter({ children }: { children: React.ReactNode }) {
    return <>{children}</>;
}
