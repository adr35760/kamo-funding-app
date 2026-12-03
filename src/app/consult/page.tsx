import type { Metadata } from 'next';
import ConsultForm from './ConsultForm';
import { CONSULT_MINUTES } from '@/lib/seminar-info-content';

export const metadata: Metadata = {
  title: `クラファン事業資金づくり診断（無料${CONSULT_MINUTES}分）のお申し込み｜KAMOファンディング`,
  description: `クラウドファンディングでの挑戦を考えている方のためのクラファン事業資金づくり診断（無料${CONSULT_MINUTES}分・オンライン）。まだアイデア段階でも大丈夫です。お名前・メールアドレス・カテゴリーの3項目から、お気軽にお申し込みください。`,
};

/**
 * 事業資金づくり診断の予約前アンケートページ（公開・認証なし）。
 *
 * 2026-11-24 t iku指示:
 *   予約スケジュールを入れる前にアンケート入力を必須にし、
 *   未入力では予約カレンダーへ進めないようにする。
 * 2026-12-04 t iku指示: 必須は3項目（お名前・メール・カテゴリー）に絞り、
 *   任意項目は未入力のまま送信できるようにした。
 *   → サイト内の相談CTA（CONSULT_URL）はすべてこのページを指す。
 *     カレンダーURLは送信完了後にだけ表示する（ConsultForm 側）。
 */
export default function ConsultPage() {
  return <ConsultForm />;
}
