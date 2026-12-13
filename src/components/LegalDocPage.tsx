import SiteHeader from '@/components/SiteHeader';
import LegalFooter from '@/components/LegalFooter';
import LegalMarkdown, { parseLegalBlocks } from '@/components/LegalMarkdown';
import '@/styles/legal-doc.css';
import type { LegalDoc } from '@/lib/legal-docs';

/**
 * 法務ページ（利用規約／プライバシーポリシー／特商法表記／キャンセルポリシー）の
 * 共通レイアウト。
 *
 * 原稿は Markdown を**一字一句そのまま**保持しており、描画は
 * LegalMarkdown（src/components/LegalMarkdown.tsx）に任せる。
 * 2026-12-13: /advisor-training が特商法表記を流用するため描画処理を分離した
 * （原稿・出力は不変。表・箇条書き・強調の扱いも同じ）。
 */
export default function LegalDocPage({ doc }: { doc: LegalDoc }) {
  // H1は原稿1行目にあるので、ページ見出しとして使う
  const blocks = parseLegalBlocks(doc.markdown);
  const h1 = blocks.find(b => b.kind === 'h1') as { kind: 'h1'; text: string } | undefined;

  return (
    <>
      <SiteHeader />
      <main className="legal-page">
        <div className="legal-container">
          <h1 className="legal-title">{h1?.text ?? doc.title}</h1>
          <LegalMarkdown markdown={doc.markdown} />
        </div>
      </main>
      <LegalFooter />
    </>
  );
}
