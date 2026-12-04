/**
 * サイト共通の実績数値（2026-11-21 t iku 指定の「正式な実績表記」）。
 *
 * 🔴 実績の数値・ラベル・注記は**このファイルだけ**を正とする。
 *    - トップ（/）・成功事例（/success）・掲載説明会LP（/lp）は
 *      `StatsBanner`（src/components/StatsBanner.tsx）を置き、
 *      文言はすべてここの定数から取る（JSX・各ページに数値を直書きしない）。
 *    - トップの下部実績欄（LP_TRUST）・メタdescription もここを参照する。
 *
 * 🔴 2026-12-01 t iku指示: サイトの実績表示は**すべてKAMOファンディング単独**の
 *    443件・約16.68億円・93.7%に統一（2026年10月31日現在）。
 *    旧「577件・約19.5億円（KAMO＋未来の扉の合算）」と内訳は使わない。
 *
 * 🔴 2026-12-04 t iku判断（数字の扱いの確定・例外は1か所だけ）:
 *    - トップの**FVだけ**が 577件／19.5億円／93.7%（**KAMO＋未来の扉の2サービス合算・直近5年**。
 *      93.7%のみKAMO単独）。FVの注記がその基準を明示する（top-lp-content.ts の LP_HERO_STATS）。
 *    - **それ以外のトップ内の実績表記は、このファイルの443件／約16.68億円／93.7%（KAMO単独）に統一**。
 *      FV以外に577・19.5が出てきたら、それは誤り（このファイルの値に直す）。
 *    - /company など別ページの実績表記はこの判断の対象外。
 */

/** 億円単位の数値表記（19.5 / 16.88 / 2.6 / 19.48）。末尾の0は落とす */
export function formatOkuYen(amount: number): string {
  return parseFloat((amount / 100_000_000).toFixed(2)).toString();
}

/** 累計案件数（KAMOファンディング単独・2026年10月31日現在） */
export const SUPPORTED_PROJECTS = 443;
/** 累計支援金額（円・KAMOファンディング単独・2026年10月31日現在） */
export const TOTAL_RAISED_ALL = 1_668_000_000;
/** 目標達成率（%・KAMOファンディング単独） */
export const ACHIEVEMENT_RATE = 93.7;

export const SUPPORTED_PROJECTS_LABEL = `${SUPPORTED_PROJECTS}件`;
/** KAMOファンディング単独の累計支援総額（= TOTAL_RAISED_LABEL と同じ基準） */
export const KAMO_RAISED_LABEL = `${formatOkuYen(TOTAL_RAISED_ALL)}億円`;
export const TOTAL_RAISED_LABEL = `約${formatOkuYen(TOTAL_RAISED_ALL)}億円`;
export const ACHIEVEMENT_RATE_LABEL = `${ACHIEVEMENT_RATE}%`;

/** 集計時点の表記（バナー注記・下部実績欄で共有） */
export const STATS_PERIOD = '2026年10月31日現在';
export const STATS_PERIOD_NOTE = `※${STATS_PERIOD}。`;

/**
 * 実績の定義文（バナー注記・下部実績欄で共有）。
 *
 * 2026-11-22 t iku指示: 両サービス合算であることと内訳、93.7%の対象（KAMO単独）を
 * 1つの注記で明示する。数値はこのファイルの定数から組み立てる（直書き禁止）。
 * 🔴 バナーとトップ下部の実績欄は**まったく同じ文**を出す（片方だけ直さない）。
 */
export const STATS_DEFINITION =
  `累計案件数${SUPPORTED_PROJECTS_LABEL}・累計支援金額${TOTAL_RAISED_LABEL}・` +
  `目標達成率${ACHIEVEMENT_RATE_LABEL}は、いずれもKAMOファンディング単独の実績です。` +
  '金額は概数です。';

/**
 * 短縮版の定義文（LPヒーローなど、横幅が狭く長文を置けない場所向け）。
 *
 * 🔴 数値は上の定数から組み立てる（直書き禁止）。内訳（16.88億／2.6億）だけを省いた形で、
 *    「両サービス合算」「93.7%はKAMO単独」の2点は必ず残す。
 *    フル注記（STATS_DEFINITION）を出せる場所ではそちらを使う。
 */
export const STATS_DEFINITION_SHORT =
  `${STATS_PERIOD_NOTE}${SUPPORTED_PROJECTS_LABEL}・${TOTAL_RAISED_LABEL}・` +
  `${ACHIEVEMENT_RATE_LABEL}はいずれもKAMOファンディング単独の実績です。`;

/**
 * 4ページ共通の実績バナー（トップ／success／lp／seminar-info）の中身。
 *
 * 🔴 2026-12-01 t iku指示: 数値はKAMOファンディング単独（443件・約16.68億円・93.7%）。
 *    両サービス合算の内訳（未来の扉2.6億円）は出さない。
 *    label が空の項目は、行の高さを揃えるため透明なプレースホルダを出す（コンポーネント側）。
 */
export const STATS_BANNER = {
  heading: '2026年10月31日現在のクラウドファンディング支援実績',
  items: [
    { value: SUPPORTED_PROJECTS_LABEL, label: '累計案件数', note: 'KAMOファンディング単独', emphasis: false },
    { value: TOTAL_RAISED_LABEL, label: '累計支援金額', note: 'KAMOファンディング単独', emphasis: false },
    { value: ACHIEVEMENT_RATE_LABEL, label: '', note: 'KAMOファンディングの目標達成率', emphasis: true },
  ],
  /** バナー下端の注記（12px）。トップ下部の実績欄とまったく同じ文にする */
  source: `${STATS_PERIOD_NOTE}${STATS_DEFINITION}`,
} as const;
