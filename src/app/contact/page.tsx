import type { Metadata } from 'next';
import ContactForm from './ContactForm';
import MentorReferralPreparing from './MentorReferralPreparing';

export const metadata: Metadata = {
  title: '質問・問い合わせ・取材依頼｜KAMOファンディング',
  description:
    'KAMOファンディングへのご質問、掲載・支援についてのお問い合わせ、メンターの紹介依頼、取材・メディア掲載のご依頼はこちらのフォームからお送りください。原則として2営業日以内にご返信します。',
};

/**
 * 質問・問い合わせ・取材依頼のページ（公開・認証なし）。
 *
 * 2026-11-25 t iku指示:「質問・問い合わせ・取材依頼はこちら」の導線が
 * サイトに無かったため新設。全ページのフッターからリンクする
 * （components/LegalFooter.tsx）。
 *
 * 2026-12-03 t iku承認モックアップ: `?topic=mentor`（トップのメンター一覧のCTA）で
 * 来たときだけ、メンターの選択UIを出す。topic なしの通常のお問い合わせは従来どおり。
 */
interface ContactPageProps {
  searchParams?: { topic?: string | string[] };
}

export default function ContactPage({ searchParams }: ContactPageProps) {
  const rawTopic = searchParams?.topic;
  const topic = Array.isArray(rawTopic) ? rawTopic[0] : rawTopic;
  // 2026-12-05 t iku指示: 一覧のメンバーは準備中のため、紹介依頼の受付は開かない。
  // 受付を再開するときは、この分岐を外せば以前のフォーム（mentorTopic）に戻る。
  if (topic === 'mentor') return <MentorReferralPreparing />;
  return <ContactForm mentorTopic={false} />;
}
