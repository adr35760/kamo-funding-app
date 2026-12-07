/**
 * /seminar-info の文言・数値のうち、差し替えが発生しうるものを1箇所に集約する。
 *
 * 🔴 実績数値は src/lib/site-stats.ts が唯一の情報源。
 *    2026-12-01 t iku指示でサイト共通の実績を「443件／約16.68億円／93.7%」
 *    （KAMOファンディング単独・2026年10月31日現在）に統一した。
 *    このファイルでも数値を直書きせず、site-stats.ts の定数から作る。
 *    本文側に数値を直接書かないこと。
 */
import {
  TOTAL_RAISED_LABEL,
  ACHIEVEMENT_RATE_LABEL,
  KAMO_RAISED_LABEL,
} from './site-stats';

/** 累計支援総額（両サービス合計・約19.5億円） */
export const NUM_JISSEKI = TOTAL_RAISED_LABEL;

/** 目標達成率（KAMOファンディング単独・93.7%） */
export const NUM_TASSEI_RATE = ACHIEVEMENT_RATE_LABEL;

/** KAMOファンディング単独の累計支援総額（16.88億円） */
export const NUM_JISSEKI_KAMO = KAMO_RAISED_LABEL;

/**
 * 数値を出すときの注記（両サービス合計・KAMO単独の区別）。
 * 🔴 実績数値を文中に出す箇所には、必ずこの注記を添える。
 */
export const NUM_JISSEKI_NOTE =
  `※2026年10月31日現在。${NUM_JISSEKI}・${NUM_TASSEI_RATE}はいずれも` +
  'KAMOファンディング単独の実績です（金額は概数）。';

/**
 * 無料個別診断45分（生島との45分）の予約カレンダー（Googleカレンダーの予約ページ）。
 *
 * 🔴 このURLは /consult の送信完了後にだけ出す。サイト内の相談CTAから直接
 *    開かせない（2026-11-24 t iku指示: アンケート未入力では予約できないようにする）。
 */
export const CONSULT_CALENDAR_URL = 'https://calendar.app.google/ejvtBroV4bRErCPM7';

/**
 * 同じ予約ページを**サイト内に埋め込む**ためのURL（2026-12-01 t iku依頼）。
 *
 * 送信完了後に別タブへ飛ばすと、日時を選ばずに戻ってくる人が出るため、
 * 完了画面にカレンダーをそのまま出す（iframe）。
 * Googleカレンダーの予約ページは短縮URL（CONSULT_CALENDAR_URL）だと
 * `?gv=true` がリダイレクトで落ちて埋め込めない。埋め込み用は実URL＋`gv=true`。
 * 🔴 予約ページを作り直したら、下のスケジュールIDを差し替える（1箇所）。
 */
const CONSULT_CALENDAR_SCHEDULE_ID =
  'AcZssZ04RGQ4E4EE9TsHK_Nwr0RLcNpTg3MxHbr34Mrwa-X_vVo7CpRUwcnCuXCGVFArBOSfv79ev41P';

export const CONSULT_CALENDAR_EMBED_URL =
  `https://calendar.google.com/calendar/appointments/schedules/${CONSULT_CALENDAR_SCHEDULE_ID}?gv=true&hl=ja`;

/**
 * 無料個別診断45分CTAの遷移先＝予約前アンケートの入力ページ。
 *
 * 2026-11-24 t iku指示: 予約スケジュールを入れる前にアンケート（氏名・性別・年齢・
 * メールアドレス・アイディア／企画・希望金額）の入力を必須にした。
 * そのためサイト内の「無料個別診断45分」CTAはすべてこの定数を参照し、外部カレンダーへ
 * 直リンクしない（URLの差し替えはこの1箇所で済ませる）。
 */
/**
 * 2026-12-07 t iku指示: トップなどの「無料個別相談に申し込む」は、
 * いきなり診断フォーム（/consult）ではなく、まず掲載説明会ページの
 * 「掲載説明会はこんな方に」へ送る（そこから無料個別診断45分へ進む2段階）。
 */
export const FLOW_ENTRY_HREF = '/seminar-info#schedule';

export const CONSULT_URL = '/consult';

/**
 * 無料個別診断45分の所要時間（分）。ヒーロー・ステップ・FAQ・SEO で共用。
 * 2026-10-26: 予約ページの実枠が 10:00–10:45 の45分だったため 60→45。
 * 変えるときはこの1行だけ（表記はすべてこの定数を参照する）。
 */
export const CONSULT_MINUTES = 45;
