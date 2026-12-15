import { LEGAL_DOCS } from '@/lib/legal-docs';
import {
  ADVISOR_BANK_DEADLINE_LABEL,
  ADVISOR_PAYMENT_GUIDE,
  ADVISOR_PAYMENT_METHODS,
} from '@/lib/advisor-training-content';

/**
 * /advisor-training の「共通事項」に出す原稿。
 *
 * 2026-12-15 t iku 指示（タスク#8）:
 *   講座ページの「共通事項（…）を開く」に /tokushoho の全文をそのまま流用していたため、
 *   セミナー用の条件（販売価格のセミナー一覧・クレジットカード／コンビニ決済・
 *   お支払い期限「開催日の前日まで」・返金規定）が、上の「本講座の販売条件」
 *   （220,000円（税込）・クレジットカード（一括）／銀行振込・5日以内）と食い違って見えていた。
 *
 * 🔴 直し方針＝文言の作り替えはしない。**共通事項だけを抜き出す**。
 *    講座の販売条件はページ上部の表（ADVISOR_TOKUSHOHO_SUPPLEMENT）に一本化し、
 *    この「共通事項」には販売事業者・運営責任者・所在地・連絡先だけを出す。
 *    /tokushoho の原稿（src/lib/legal-docs.ts）自体はセミナー用として**変更しない**
 *    （本番で公開中のページで、他サービスと共有しているため）。
 *
 * 🔴 このファイルはサーバー側（page.tsx）からのみ読み込む。
 *    フォームなどクライアント側の模块から import しないこと（原稿が配信JSに載る）。
 */

/** 「共通事項」に残す見出し（この並び順で出す） */
export const ADVISOR_COMMON_TERM_HEADINGS = [
  '販売事業者',
  '運営責任者',
  '所在地',
  '電話番号',
  'メールアドレス',
  'ホームページURL',
] as const;

/**
 * 共有の特商法原稿から、指定した見出しの節だけを抜き出す。
 * 見出し行（# / ##）は節の区切りとして扱い、本文の文字は加工しない。
 */
export function extractMarkdownSections(markdown: string, headings: readonly string[]): string {
  const chunks: { heading: string | null; body: string[] }[] = [];
  let current: { heading: string | null; body: string[] } = { heading: null, body: [] };

  for (const line of markdown.split('\n')) {
    const h2 = /^##\s+(.+?)\s*$/.exec(line);
    if (h2) {
      chunks.push(current);
      current = { heading: h2[1], body: [] };
      continue;
    }
    if (/^#\s+/.test(line)) continue; // ページ側に同じ見出しがあるので落とす
    current.body.push(line);
  }
  chunks.push(current);

  return chunks
    .filter(chunk => chunk.heading !== null && headings.includes(chunk.heading))
    .map(chunk => `## ${chunk.heading}\n\n${chunk.body.join('\n').trim()}`)
    .join('\n\n');
}

/**
 * 「お支払い方法」の節。
 *
 * 2026-12-15 t iku 指示:「共通事項に支払い方法も入れる」。
 * セミナー用の「クレジットカード／コンビニ決済」ではなく、**この講座の2択**を出す。
 * 文言はフォームの選択肢（ADVISOR_PAYMENT_METHODS）と期限の定数をそのまま使う。
 */
const ADVISOR_PAYMENT_TERMS_MARKDOWN = [
  '## お支払い方法',
  '',
  ...ADVISOR_PAYMENT_METHODS.map(m =>
    m.value === 'bank'
      ? `- **${m.label}**：${m.hint}お振込みは${ADVISOR_BANK_DEADLINE_LABEL}にお願いします。`
      : `- **${m.label}**：${m.hint}`,
  ),
  '',
  `※${ADVISOR_PAYMENT_GUIDE.note}`,
].join('\n');

/** ページに出す「共通事項」の原稿（事業者情報＋お支払い方法） */
export const ADVISOR_COMMON_TERMS_MARKDOWN =
  extractMarkdownSections(LEGAL_DOCS.tokushoho.markdown, ADVISOR_COMMON_TERM_HEADINGS) +
  '\n\n' +
  ADVISOR_PAYMENT_TERMS_MARKDOWN;
