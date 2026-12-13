/**
 * /partner-session-announce の実績ブロックで使う文言・数値。
 *
 * 🔴 数値はここに直書きしない。すべてサイトの定数から作る。
 *    - 577件／約19.5億円＝ top-lp-content.ts の LP_HERO_STATS（トップFVと同じ基準・直近5年・2サービス合算）
 *    - 443件／16.68億円／93.7%＝ site-stats.ts（KAMOファンディング単独・2026年10月31日現在）
 *    1ページに2つの基準が出るので、**どちらが合算・単独か**を文面上で必ず書く（混同すると実績の誇張になる）。
 *
 * 2026-12-14 t iku指示（Spark経由）:
 *   - 表記は「直近5年・2サイト合計 577件／支援総額 約19.5億円（KAMOファンディング単独では
 *     443件・16.68億円、目標達成率93.7%）。いずれも過去の結果です。」の1文。
 *   - 依頼文の「16.69億円」は社内資料側の丸め。公開面の正は site-stats.ts の
 *     16.68億円（1,668,000,000円）なのでそちらを出す（2026-12-13 にも同じ判断で報告済み）。
 *     16.69が正なら site-stats.ts の TOTAL_RAISED_ALL を直せば全ページ一括で変わる。
 *   - 「いずれも過去の結果です。」を必ず添える。
 */
import { LP_HERO_STATS } from './top-lp-content';
import {
  SUPPORTED_PROJECTS_LABEL,
  KAMO_RAISED_LABEL,
  ACHIEVEMENT_RATE_LABEL,
} from './site-stats';

/** 「直近5年・2サイト合計」 */
export const PSA_STATS_SCOPE = '直近5年・2サイト合計';

/** 「577件」（LP_HERO_STATS の1つめ＝2サービス合算・直近5年） */
export const PSA_STATS_TOTAL_COUNT = `${LP_HERO_STATS.items[0].value}${LP_HERO_STATS.items[0].unit}`;

/** 「約19.5億円」（LP_HERO_STATS の2つめ＝2サービス合算・直近5年） */
export const PSA_STATS_TOTAL_RAISED = `約${LP_HERO_STATS.items[1].value}${LP_HERO_STATS.items[1].unit}`;

/**
 * 括弧書きの内訳（KAMOファンディング単独）。
 * 画面では「（KAMOファンディング単独では443件・16.68億円、目標達成率93.7%）」と出る。
 * 🔴 数値と単位の途中で改行されないよう、件数・金額・率はページ側で nowrap の span に入れる。
 */
export const PSA_STATS_KAMO_COUNT = SUPPORTED_PROJECTS_LABEL;
export const PSA_STATS_KAMO_RAISED = KAMO_RAISED_LABEL;
export const PSA_STATS_KAMO_RATE = ACHIEVEMENT_RATE_LABEL;

/** 🔴 必ず添える一文 */
export const PSA_STATS_PAST_NOTE = 'いずれも過去の結果です。';
