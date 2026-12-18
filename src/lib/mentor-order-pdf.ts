import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { PDFDocument } from 'pdf-lib';
import type { Mentor } from './mentors';

/**
 * 2026-12-18 t iku指示: メンター紹介の注文PDF。
 * 「チェックしたメンバーをA4 1枚にまとめる」仕様で、左に写真、右に
 * 肩書・専門分野・お役に立てることを並べた「行」を縦に重ねる。
 *
 * 素材は scripts/generate-mentor-pdfs.py が作る:
 *   - public/mentors/pdf/order-template.pdf … A4のヘッダー・フッター（中央 228mm が行エリア）
 *   - public/mentors/pdf/blocks/<id>.pdf … 1名分の行（210mm × 38mm）
 * 実行時に pdf-lib で重ねるだけなので、サーバーに Chromium は要らない。
 */

const PUBLIC_ORIGIN = 'https://www.crowdfunding.co.jp';
const MM_TO_PT = 72 / 25.4;

/** order-template.pdf の行エリアの上端（mm）。スクリプトの .page padding + .topbar と一致させる */
const ROWS_TOP_MM = 21;
/** 行エリアの高さ（mm）。6名 × 38mm */
const ROWS_HEIGHT_MM = 228;
/** 1名分の行ブロックの高さ（mm）。blocks/*.pdf のページ高さ */
const ROW_BLOCK_HEIGHT_MM = 38;

async function readAsset(relPath: string): Promise<Buffer | null> {
  try {
    return await readFile(join(process.cwd(), 'public', relPath));
  } catch {
    // バンドルに含まれていない場合の保険として、本番URLから取得を試みる
    try {
      const res = await fetch(`${PUBLIC_ORIGIN}/${relPath}`);
      if (res.ok) return Buffer.from(await res.arrayBuffer());
    } catch (e) {
      console.error(`注文PDFの素材を取得できませんでした (${relPath}):`, e);
    }
    return null;
  }
}

export async function buildMentorOrderPdf(mentors: Mentor[]): Promise<Uint8Array> {
  if (mentors.length === 0) throw new Error('メンターが選択されていません');

  const templateBytes = await readAsset('mentors/pdf/order-template.pdf');
  if (!templateBytes) throw new Error('注文PDFのテンプレートを読み込めませんでした');

  const doc = await PDFDocument.load(templateBytes);
  const page = doc.getPages()[0];
  const pageW = page.getWidth();
  const pageH = page.getHeight();

  const embedded = [];
  for (const mentor of mentors) {
    const bytes = await readAsset(`mentors/pdf/blocks/${mentor.id}.pdf`);
    if (!bytes) {
      console.error(`メンターの行PDFを読み込めませんでした（${mentor.id}）`);
      continue;
    }
    const [embed] = await doc.embedPdf(bytes, [0]);
    embedded.push(embed);
  }
  if (embedded.length === 0) throw new Error('メンターの行PDFを読み込めませんでした');

  const areaTopPt = pageH - ROWS_TOP_MM * MM_TO_PT;
  const areaH = ROWS_HEIGHT_MM * MM_TO_PT;
  const naturalH = ROW_BLOCK_HEIGHT_MM * MM_TO_PT;

  // 6名まではそのまま、7名以上は1枚に収まるように縮小する
  const count = embedded.length;
  const rowH = Math.min(naturalH, areaH / count);
  const scale = rowH / naturalH;
  const drawW = pageW * scale;
  const x = (pageW - drawW) / 2;
  const topY = areaTopPt; // 行は上寄せ（少人数のときもヘッダーの下から並べる）

  embedded.forEach((embed, i) => {
    const y = topY - rowH * (i + 1);
    page.drawPage(embed, { x, y, width: drawW, height: rowH });
  });

  return await doc.save();
}
