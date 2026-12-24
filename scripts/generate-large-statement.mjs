import fs from 'node:fs';
import path from 'node:path';

const ROW_COUNT = Number(process.argv[2] ?? 5000);
const outDir = path.resolve(process.cwd(), 'data', 'generated');
const outFile = path.join(outDir, `large-${ROW_COUNT}-rows.csv`);

fs.mkdirSync(outDir, { recursive: true });

const descriptions = [
  'Thu doanh thu goi SaaS',
  'Thanh toan hoa don Cloud',
  'Chi phi Marketing Ads',
  'Phi chuyen khoan ngan hang',
  'Thanh toan hop dong tu van',
  'Chi phi tien ich van phong',
];

const lines = ['transaction_date,description,reference_code,amount_minor,currency'];
const start = Date.UTC(2026, 0, 1);

for (let i = 1; i <= ROW_COUNT; i++) {
  const date = new Date(start + (i % 360) * 86_400_000).toISOString().slice(0, 10);
  const desc = descriptions[i % descriptions.length];
  const isInflow = i % 3 === 0;
  const base = ((i * 7919) % 500 + 1) * 100_000;
  const amount = isInflow ? base : -base;
  const ref = `BENCH-${String(i).padStart(6, '0')}`;
  lines.push(`${date},${desc} #${i},${ref},${amount},VND`);
}

fs.writeFileSync(outFile, `${lines.join('\n')}\n`, 'utf8');
console.log(`Generated ${ROW_COUNT} rows at ${outFile}`);
