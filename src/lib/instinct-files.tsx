// بدائل محلية للمكوّنات اللي اللعبة بتستخدمها على منصة النشر، عشان المشروع يشتغل لوحده على أي استضافة.
import React, { useCallback, useEffect, useRef, useState } from 'react';

/** تخزين محلي على الجهاز (نقاط، ذهب، قلوب، صوت). */
export function useLocalState<T>(key: string, initial: T): [T, (value: T) => void, { ready: boolean }] {
    const [value, setValue] = useState<T>(initial);
    const [ready, setReady] = useState(false);

    useEffect(() => {
        try {
            const raw = window.localStorage.getItem(key);
            if (raw != null) setValue(JSON.parse(raw) as T);
        } catch {
            // التخزين مقفول في بعض المتصفحات؛ اللعبة بتكمل في الذاكرة.
        }
        setReady(true);
    }, [key]);

    const set = useCallback((next: T) => {
        setValue(next);
        try {
            window.localStorage.setItem(key, JSON.stringify(next));
        } catch {
            // نفس السبب فوق.
        }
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
