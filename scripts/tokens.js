// Writes public/tokens.css from replica/design/tokens.json.
import { readFileSync, writeFileSync } from "node:fs";
const t = JSON.parse(readFileSync("replica/design/tokens.json", "utf8")), out = [];
for (const [k, v] of Object.entries(t.color)) out.push(`--${k}: ${v};`);
for (const [k, v] of Object.entries(t.type)) out.push(`--text-size-${k}: ${v.size / 16}rem;`, `--line-${k}: ${v.line / 16}rem;`);
t.space.forEach((v, i) => out.push(`--space-${i}: ${v}px;`));
for (const [k, v] of Object.entries(t.radius)) out.push(`--radius-${k}: ${v}px;`);
for (const [k, v] of Object.entries(t.shadow)) out.push(`--shadow-${k}: ${v};`);
for (const [k, v] of Object.entries(t.motion)) out.push(`--motion-${k}: ${v};`);
out.push(`--font-sans: ${t.font.sans};`, `--font-display: ${t.font.display};`, `--max: ${t.layout.max_content}px;`);
writeFileSync("public/tokens.css", `/* Generated from replica/design/tokens.json. Edit that file, then run: node scripts/tokens.js */\n:root {\n  ${out.join("\n  ")}\n}\n`);
