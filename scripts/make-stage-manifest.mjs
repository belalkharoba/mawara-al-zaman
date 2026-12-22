// يولّد src/stages/manifest.ts من الصور الموجودة في src/stages/
// الاستخدام: npm run stages
import { readdirSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dir = join(root, 'src', 'stages');
const EXTS = ['.jpg', '.jpeg', '.png', '.webp'];

const files = readdirSync(dir)
    .filter((f) => EXTS.includes(f.slice(f.lastIndexOf('.')).toLowerCase()))
    .sort();

const lines = files.map((f, i) => `import img${i} from './${f}';`);
const map = files.map((f, i) => `    '${f}': img${i},`);

const out = `// ملف مولّد أوتوماتيك — متعدّلوش بإيدك.
// لتوليده من جديد: npm run stages
// بيقرا كل الصور في src/stages/ ويحوّلها لاستيرادات ثابتة،
// عشان الصور تشتغل على أي استضافة ساكنة (GitHub Pages) وعلى أي بيلد.
${lines.join('\n')}${lines.length ? '\n' : ''}
export const STAGE_IMAGES: Record<string, string> = {
${map.join('\n')}${map.length ? '\n' : ''}};
`;

writeFileSync(join(dir, 'manifest.ts'), out, 'utf8');
console.log(`stages manifest: ${files.length} image(s)`);
