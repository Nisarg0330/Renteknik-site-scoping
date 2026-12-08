// tokens.css → apps/mobile/src/theme.gen.ts, so the phone app uses the same design tokens.
// Light + dark colours, phone-size overrides, numbers for px, {fontSize, lineHeight, fontWeight} for type.
// `--check` fails if the generated file is out of date (used by check:tokens).
import { readFileSync, writeFileSync } from 'node:fs';

const css = readFileSync('src/styles/tokens.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const block = (re) => (css.match(re)?.[1] ?? '');
const vars = (s) => Object.fromEntries([...s.matchAll(/--([\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));

const base = { ...vars(block(/:root\s*\{([\s\S]*?)\n\}/)), ...vars(block(/max-width:\s*639px\)\s*\{\s*:root\s*\{([\s\S]*?)\}/)) };
const dark = vars(block(/:root\[data-theme='dark'\]\s*\{([\s\S]*?)\}/));

const camel = (k) => k.replace(/-(\w)/g, (_, c) => c.toUpperCase());
const colour = (v) => /^(#|rgba?\()/.test(v);
const px = (v) => /^-?[\d.]+px$/.test(v);
const font = (v) => v.match(/^(\d+) ([\d.]+)px\/([\d.]+)px/);

const colours = (src) => Object.fromEntries(Object.entries(src).filter(([, v]) => colour(v)).map(([k, v]) => [camel(k), v]));
const size = Object.fromEntries(Object.entries(base).filter(([, v]) => px(v)).map(([k, v]) => [camel(k), parseFloat(v)]));
const type = Object.fromEntries(Object.entries(base).filter(([k, v]) => k.startsWith('t-') && font(v)).map(([k, v]) => {
  const [, w, s, l] = font(v);
  return [camel(k.slice(2)), { fontSize: +s, lineHeight: +l, fontWeight: w }];
}));
const light = colours(base);

const out = `// GENERATED from src/styles/tokens.css by scripts/tokens-to-ts.mjs. Do not edit; run \`npm run tokens:mobile\`.
export const light = ${JSON.stringify(light, null, 2)};
export const dark: typeof light = { ...light, ...${JSON.stringify(colours(dark), null, 2)} };
export const size = ${JSON.stringify(size, null, 2)} as const;
export const type = ${JSON.stringify(type, null, 2)} as const;
`;
const file = 'apps/mobile/src/theme.gen.ts';
if (process.argv.includes('--check')) {
  let cur = '';
  try { cur = readFileSync(file, 'utf8'); } catch {}
  if (cur !== out) { console.error(`${file} is out of date: run npm run tokens:mobile`); process.exit(1); }
} else writeFileSync(file, out);
