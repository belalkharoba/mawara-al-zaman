/**
 * مراجعة بنك المصادر — بيطلع تقرير عن كل سؤال: مصدره الجديد (sources) ولا القديم (source)،
 * وهل فيه رابط مباشر، وهل المصدر كتاب من غير رقم صفحة.
 * التشغيل: npm run sources
 */
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const data = JSON.parse(fs.readFileSync(path.join(root, 'src/stages.json'), 'utf8'));
const isUrl = (v) => /^https?:\/\/\S+$/i.test(String(v || '').trim());

const rows = [];
const totals = { questions: 0, newSources: 0, legacyUrl: 0, legacyText: 0, booksNoPage: 0, withDirectUrl: 0, unverifiedBooks: 0 };

for (const stage of data.stages) {
    for (let i = 0; i < stage.questions.length; i++) {
        const q = stage.questions[i];
        totals.questions++;
        const list = Array.isArray(q.sources) ? q.sources : null;
        let kind;
        if (list && list.length) {
            kind = 'new';
            totals.newSources++;
            if (list.some((s) => isUrl(s.url))) totals.withDirectUrl++;
            totals.unverifiedBooks += list.filter((s) => s.unverified).length;
        } else if (isUrl(q.source)) {
            kind = 'legacy-url';
            totals.legacyUrl++;
            totals.withDirectUrl++;
        } else {
            kind = 'legacy-text';
            totals.legacyText++;
            if (/\(|Press|University|دار|مطبعة/i.test(String(q.source || ''))) totals.booksNoPage++;
        }
        rows.push({
            stage: stage.id,
            index: i,
            kind,
            hasUrl: list ? list.some((s) => isUrl(s.url)) : isUrl(q.source),
            kinds: list ? [...new Set(list.map((s) => s.kind || '?'))] : [],
            source: list ? list.map((s) => s.label).join(' / ') : q.source,
        });
    }
}

const pending = rows.filter((r) => !(r.kind === 'new' && r.hasUrl));
const byStage = data.stages.map((s) => {
    const items = rows.filter((r) => r.stage === s.id);
    return {
        id: s.id,
        title: s.title,
        total: items.length,
        done: items.filter((r) => r.kind === 'new' && r.hasUrl).length,
        pending: items.filter((r) => !(r.kind === 'new' && r.hasUrl)).length,
    };
});

const BATCH = 40;
const plan = {
    contentVersion: data.version,
    contentBatch: data.contentBatch,
    updated: data.updated,
    totals,
    pending: pending.length,
    batchesAt40: Math.ceil(pending.length / BATCH),
    byStage,
};

fs.writeFileSync(path.join(root, 'corrections/sources-report.json'), JSON.stringify({ plan, pending }, null, 2) + '\n');

const lines = [];
lines.push(`# خطة بنك المصادر — نسخة الأسئلة ${data.version}`);
lines.push('');
lines.push(`آخر تحديث: ${data.updated} — الدفعة ${data.contentBatch}`);
lines.push('');
lines.push('## الأرقام');
lines.push('');
lines.push(`- إجمالي الأسئلة: ${totals.questions}`);
lines.push(`- أسئلة بالمصادر الجديدة (أكتر من مصدر + نوع + رابط): ${totals.newSources}`);
lines.push(`- أسئلة بالمصدر القديم — رابط مباشر: ${totals.legacyUrl}`);
lines.push(`- أسئلة بالمصدر القديم — نص من غير رابط: ${totals.legacyText}`);
lines.push(`- منها مصادر كتب/أبحاث من غير رقم صفحة: ${totals.booksNoPage}`);
lines.push(`- مراجع كتابية متعلّم عليها «مش متحقق منه أونلاين»: ${totals.unverifiedBooks}`);
lines.push(`- فاضل يتراجع: ${pending.length} سؤال، يعني ${Math.ceil(pending.length / BATCH)} دفعة من ${BATCH} سؤال.`);
lines.push('');
lines.push('## التوزيع على المراحل');
lines.push('');
lines.push('| المرحلة | الإجمالي | خلص | فاضل |');
lines.push('| --- | --- | --- | --- |');
for (const s of byStage) lines.push(`| ${s.title} (\`${s.id}\`) | ${s.total} | ${s.done} | ${s.pending} |`);
lines.push('');
lines.push('## إزاي تكمّل');
lines.push('');
lines.push('1. افتح `corrections/sources-report.json` واختار دفعة (٤٠ سؤال من مرحلة واحدة).');
lines.push('2. راجع كل سؤال من مصدره الأصلي، وحوّل حقله لـ `sources` بالشكل:');
lines.push('');
lines.push('```json');
lines.push('"sources": [');
lines.push('  { "kind": "museum", "label": "المتحف المصري بالقاهرة — بطاقة القطعة", "url": "https://..." },');
lines.push('  { "kind": "study", "label": "Bowman, Egypt After the Pharaohs", "ref": "ص. ٤٢", "url": "https://..." }');
lines.push(']');
lines.push('```');
lines.push('');
lines.push('3. الأنواع: `primary` مصدر أولي (نص قديم/أثر)، `museum` متحف أو وزارة، `study` دراسة حديثة، `encyclopedia` موسوعة.');
lines.push('4. شغّل `npm run sources` تاني عشان الأرقام تتحدّث، وزوّد `version` في `src/stages.json` مع كل دفعة.');
fs.writeFileSync(path.join(root, 'corrections/sources-plan.md'), lines.join('\n') + '\n');

console.log(JSON.stringify(plan.totals));
console.log('فاضل:', pending.length, '| دفعات ٤٠:', Math.ceil(pending.length / BATCH));
