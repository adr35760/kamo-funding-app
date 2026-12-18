/**
 * 6名分がオーダーされた想定のサンプルPDF（A4 1枚）を生成する。
 * 実行時の注文PDFと同じ組み立て（src/lib/mentor-order-pdf.ts）を使う。
 */
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { MENTORS } from '../src/lib/mentors';
import { buildMentorOrderPdf } from '../src/lib/mentor-order-pdf';

async function main() {
  const out = path.join(process.cwd(), 'public', 'mentors', 'pdf', 'example-6.pdf');
  const bytes = await buildMentorOrderPdf(MENTORS.slice(0, 6));
  await writeFile(out, bytes);
  console.log('generated', out);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
