/**
 * トップページ（LP）の文言・数値・カード定義。
 *
 * 🔴 LP実装仕様書 v1.1（t ikuさん）§3.2 / §4 / §5 / §7 の文言を**そのまま**置く。
 *    ここを直せばページ全体に反映される（JSX側にコピーを直書きしない）。
 *
 * 🔴 数値は必ず既存の定数を参照する（直書き禁止）:
 *    - トップの実績数値（577件／約19.5億円／93.7%） → site-stats.ts
 *      （3ページ共通の StatsBanner と LP_TRUST が共有する唯一の情報源）
 *    - 紹介料率   → reward-calc.ts の REWARD_CONFIG.REFERRAL_REWARD_RATE
 *
 * 🔴 未確定のものは数字を作らない（§6 / §12）。伴走プロジェクト数は根拠が無いため
 *    表示しない（2026-11-08 t iku指示「確認済みの値のみ」）。
 */

import { CONSULT_URL, CONSULT_MINUTES } from './seminar-info-content';
import { REWARD_CONFIG } from './reward-calc';
import { SPOT_PLAN_PRICE } from './pricing-plans';
import {
  SUPPORTED_PROJECTS_LABEL,
  TOTAL_RAISED_LABEL,
  ACHIEVEMENT_RATE_LABEL,
  STATS_PERIOD_NOTE,
  STATS_DEFINITION,
} from './site-stats';
import {
  PLATFORM_FEE_LABEL,
  PLATFORM_FEE_TAX_LABEL,
  PLATFORM_FEE_SHORT,
  PAYMENT_FEE_INCLUDED_NOTE,
  SUPPORT_PERIOD_LABEL,
} from './site-fees';

/** 万円未満を切り上げた「◯億◯,◯◯◯万円」表記（既存の実績表記と同じ切り上げ方針） */
export function formatManYen(amount: number): string {
  const man = Math.ceil(amount / 10_000);
  const oku = Math.floor(man / 10_000);
  const rest = man % 10_000;
  if (oku > 0 && rest > 0) return `${oku}億${rest.toLocaleString('ja-JP')}万円`;
  if (oku > 0) return `${oku}億円`;
  return `${man.toLocaleString('ja-JP')}万円`;
}

/** 紹介料率の表示（0.02 → 2%） */
function formatPercent(rate: number): string {
  return `${Math.round(rate * 1000) / 10}%`;
}

// ===== Z1 ファーストビュー =====
/**
 * FVの実績3つ（2026-12-03 t iku指示・正式依頼文の数値）。
 *
 * 🔴 **サイト内の他の実績表示とは基準が違う**。混ぜない。
 *    - ここ（FV）＝**直近5年間・2サービス合算**（KAMOファンディング＋未来の扉）で
 *      577件／19.5億円／達成率93.7%（達成率だけはKAMO単独）。
 *    - `site-stats.ts` / `company.ts` の実績＝**KAMOファンディング単独**の
 *      443件／約16.68億円／93.7%（2026年10月31日現在）。
 *    → この3つを `site-stats.ts` の定数に置き換えたり、逆に他セクションへ
 *      577件／19.5億円を写したりしないこと。注記（statsNote）が基準の違いを明示する。
 *
 * 🔴 2026-12-04 t iku判断: **FVはこの577件／19.5億円／93.7%のままで確定**（変更しない）。
 *    トップ内のFV以外（実績バナー・成功事例の後・FAQ・フォーム等）は、すべて
 *    `site-stats.ts` の443件／約16.68億円／93.7%（KAMO単独）に揃える。
 *    両方に基準の注記が付いていることが前提（FV＝statsNote／バナー＝STATS_DEFINITION）。
 */
export const LP_HERO_STATS = {
  items: [
    { value: '577', unit: '件', label: '支援実績' },
    { value: '19.5', unit: '億円', label: '累計支援総額' },
    { value: '93.7', unit: '%', label: '目標達成率' },
  ],
  /** 集計期間・対象サービスの注記（t iku指定の文面。他セクションの実績表記とは別基準） */
  note: '※直近5年間。支援件数・総額は2サービス合算。達成率はKAMOファンディング単独。',
} as const;

export const LP_HERO = {
  /**
   * 2026-11-19 t iku指示: FVの左側コピーを全面差し替え。
   *   焼き込み見出しは画像から除去し、テキストはすべてHTMLで表示する。
   * 2026-12-03 t iku指示: 「無料診断の申し込み率を上げる」ための全面刷新。
   *   サービスの説明より「お客様が得られる未来」を主役にし、実績3つと診断CTAをFVに置く。
   *   既存の人物写真（KV）はそのまま活かす。
   */
  image: '/lp/kv-hero-20261120.jpg',
  imageAlt: 'KAMOファンディングの担当者',
  eyebrow: '新商品・店舗開業・出版・新規事業に挑戦する方へ',
  /** 見出しは2行固定。Safariの語中折れを避けるため、改行位置はJSX側で明示する */
  titleLines: ['資金も、最初のお客様も。あなたの挑戦を、', '一緒にカタチに。'],
  sub: 'クラウドファンディングを活用して、資金を集めながら、あなたの事業を応援してくれるファンをつくる。',
  /** 実績3つ（基準の違いは LP_HERO_STATS のコメントを参照） */
  stats: LP_HERO_STATS,
  // 2026-12-03 t iku指示: CTAは診断の入口（遷移先は現行の /consult のまま）
  cta: '自分の企画で何ができるか無料で相談する',
  ctaNote: `オンライン${CONSULT_MINUTES}分・初めての方も歓迎`,
  /** 2026-11-24 t iku指示: 相談CTAはすべて予約前アンケート（CONSULT_URL=/consult）に統一 */
  ctaHref: CONSULT_URL,
  /** 補助導線（説明会LPへ）
   *  2026-12-03 t iku指示: 「クラファンの集まる仕組み！全体像を知りたい方へ！掲載説明会に参加する！」に変更 */
  subCtaLead: 'クラファンの集まる仕組み！全体像を知りたい方へ！',
  subCta: '掲載説明会に参加する！',
  subCtaHref: '/lp',
  /**
   * 2026-12-01 t iku指示: 45分診断CTA（赤いbox）のすぐ下にリアルセミナー告知バナー。
   *   遷移先は /real-seminar（2026-12-08 リアル回＝鴨頭嘉人特別参加会）。
   *   文言は指示どおりの2要素に保つ（見出し＋「今すぐチェック」）。
   */
  realSeminarBanner: {
    text: 'リアルセミナー＆ビジネス交流会（鴨頭嘉人特別参加会）',
    cta: '今すぐチェック',
    href: '/real-seminar',
  },
  // 2026-11-22 t iku回答: 手数料は公開（20%に決済手数料5%を含む）。※有償サポートの表記は2026-12-03に料金メニュー基準へ変更
  note: `※診断は無料です。掲載手数料は${PLATFORM_FEE_SHORT}。有償サポートは料金メニューのプランから選べます。`,
} as const;

/**
 * ヘッダー右上の青いボタンの文言（2026-12-04）。
 *
 * 🔴 **FVの主CTAと同じ訴求に揃える**（旧「自分の企画で資金がつくれるのか？個別相談応募（45分）」は
 *    「個別相談」表記が2026-11-26の全面改称前の言葉のままだった）。文言は LP_HERO.cta から作る
 *    ＝2か所に同じコピーを書かない。
 * 🔴 ヘッダーでは2行に折り返す。折り返し位置は「無料で」の直前（`\n` は top-lp.css の
 *    `.tlp-page .site-header-cta { white-space: pre-line }` で改行になる）。
 *    1行（19字＝約248px）にすると今の232pxより16px広がり、ナビがヘッダーの器からはみ出すため2行。
 */
export const LP_HERO_HEADER_CTA = LP_HERO.cta.replace('無料で', '\n無料で');

// ===== Z3 クラファンから、その先の事業成長へ（3ステップ→STEP1〜4） =====
/**
 * 2026-12-04 t iku指示（トップ改修・優先順位8）:
 *   既存の3ステップを **STEP1〜4 の事業成長モデル**に拡張する。
 *   ・STEP1〜3 は既存の3ステップ（01〜03）の本文・「今後の構想」札をそのまま引き継ぎ、
 *     見出しだけを t iku 指定の言葉（クラファン／商品・サービスの継続販売／専門家・企業との連携）に置き換える。
 *   ・STEP4「次の挑戦」は新規（t iku 指定の文言と、そこから外れない補足1文）。
 *   ・見出し・注記・CTAは既存のまま。
 *   🔴 提供中と今後の構想は札で区別する（STEP1＝提供中／STEP2〜4＝今後の構想）。
 *      STEP3の本文にある「約20社のメンター企業」は mentors.ts の件数（20社）と一致。
 */
export const LP_STEPS = {
  heading: 'クラファンから、その先の事業成長へ',
  /** カードの左上に出す「STEP」の飾り文字（数字の前に置く） */
  stepLabel: 'STEP',
  items: [
    {
      no: '01',
      title: 'クラファン',
      detail: '資金調達・市場検証・最初の顧客',
      body:
        '新しい商品やサービスを先行販売し、売上をつくりながら、お客様の反応を確かめます。',
      future: false,
    },
    {
      no: '02',
      title: '商品・サービスの継続販売',
      detail: '',
      body:
        '講座・事業資金づくり診断・研修などを商品にし、販売ページ、予約、決済、顧客管理をオンラインで扱える仕組みを整えます。',
      future: true,
    },
    {
      no: '03',
      title: '専門家・企業との連携',
      detail: '集客・商品改善・法人営業',
      body:
        '約20社のメンター企業との連携を通じて、商品改善・集客・法人営業など、その時点の課題に合った専門家につなぎます。',
      future: true,
    },
    {
      no: '04',
      title: '次の挑戦',
      detail: '新規事業・挑戦者同士のつながり',
      body:
        'クラウドファンディングで生まれた顧客や仲間とともに、新しい事業や次の挑戦へ。',
      future: true,
    },
  ],
  /** 提供前の機能と、いま相談できる内容を区別するための札（既存の流儀のまま） */
  futureTag: '今後の構想',
  /** STEP1（いま提供している内容）に付ける札。未提供のSTEPと一目で区別する */
  currentTag: '提供中',
  note:
    '「今後の構想」と記載した機能・支援は提供開始前です。現在ご相談いただける内容は、ページ下部の4つの入り口からご確認ください。',
  /** 4ステップ直後に置く無料診断ボタン（文言はFVの主CTAと同じ） */
  cta: '新しい商品・サービスの売り方を診断する',
} as const;

// ===== Z2 共感 =====
export const LP_EMPATHY = {
  heading: 'その挑戦、一人で抱えていませんか。',
  body:
    '資金は足りない。売り方はわからない。最初のファンも、まだいない。クラウドファンディングは「資金調達」ではなく「最初のファンづくり」です。でも、ページづくり・集客・宣言まで、やることは山積み。',
  lead: 'だから、私たちは「挑戦そのもの」に寄り添う4つの入り口を用意しました。',
} as const;

// ===== Z3 分岐ハブ（4カード） =====
/**
 * 4つの入り口（その他の事業）の見出し（2026-12-04）。
 *
 * 🔴 これまで見出しが読み上げ用（sr-only）しか無く、画面には英字ラベル ENTRANCE と
 *    導入の1文だけが出ていた。可視見出し「その他の事業」を立てる。
 *    カード・リンク・文言は変えない（見出しの追加のみ）。
 */
export const LP_HUB = {
  heading: 'その他の事業',
} as const;

export interface LpCard {
  /** 入り口番号（1〜4）。計測の entrance と一致させる */
  id: 1 | 2 | 3 | 4;
  /** 番号バッジ（①②③④） */
  badge: string;
  image: string;
  heading: string;
  body: string;
  cta: string;
  note: string;
  /** カード下部の小さな注記（本文2文の制約を守るため本文とは分ける） */
  footnote?: string;
  /** 相談の入り口はすべて予約前アンケート（CONSULT_URL=/consult）／それ以外は各ページ */
  href: string;
}

export const LP_CARDS: LpCard[] = [
  {
    id: 1,
    badge: '①',
    image: '/lp/card1.jpg',
    heading: 'クラファンに挑戦したい',
    // 2026-11-22 t iku指示: 「目標達成100%を一緒に狙います」を差し替え
    // （約4か月の支援範囲は契約内容との一致を t iku 確認中。月数の表現は変えない）
    body: `企画設計からリターン、ページ制作、集客まで。目標達成に向けて、${SUPPORT_PERIOD_LABEL}間伴走します。`,
    footnote: '※プロジェクト例・支援者データを説明会で公開',
    cta: '診断する（無料）',
    note: '診断無料・最短24時間返信',
    // 2026-11-24 t iku指示: 事業資金づくり診断の入口は予約前アンケート（/consult）に一本化
    href: CONSULT_URL,
  },
  {
    id: 2,
    badge: '②',
    image: '/lp/card2.jpg',
    heading: '挑戦者を紹介したい',
    body:
      '知り合いの挑戦を、そのまま応援に。案件をご紹介いただき成立すると、紹介料をお支払いします。リピート案件も対象。',
    cta: '紹介パートナー登録',
    note: `紹介料${formatPercent(REWARD_CONFIG.REFERRAL_REWARD_RATE)}・リピート還元あり`,
    href: '/partners',
  },
  {
    id: 3,
    badge: '③',
    image: '/lp/card3.jpg',
    heading: 'アドバイザーで働きたい',
    body:
      'クラファンの知識を、あなたの働き方に。認定講座の修了後、副業・独立どちらでも活躍できます。',
    cta: '講座説明会を予約',
    note: 'オンライン開催・60分',
    // TODO(t iku確定待ち): 本来は講座説明会の予約カレンダーURL。現在は暫定で既存の告知ページ。
    href: '/partner-session-announce',
  },
  {
    id: 4,
    badge: '④',
    // 2026-11-08 t iku指示: ④はFOEX公式のバナー画像に差し替え
    image: '/lp/card4-expo.jpg',
    heading: 'スタートアップEXPOに出展したい',
    body:
      // 2026-11-08 t iku指示: 外部サイトへ直接送るため、資料送付を約束する文言を外す
      '製品を届けたい決裁者が、会場に集まる。出展の概要・スケジュール・費用は、公式サイトでご確認いただけます。',
    cta: 'スタートアップEXPOを見る',
    // 2026-11-08 t iku指示: ④は公式サイト（FOEX STARTUP）へ直接送る。
    note: '公式サイトが開きます',
    href: 'https://foex.online/startup/',
  },
];

// ===== 実績数値（2026-11-21 t iku指定） =====
/**
 * 🔴 実績数値は src/lib/site-stats.ts が唯一の情報源。
 *    トップのバナー（StatsBanner）・下部の実績欄（LP_TRUST）・メタdescription は
 *    すべてそこを参照する（このファイルにも各ページにも数値を直書きしない）。
 *    旧値（16億8,752万円／95%）はトップでは使わない。
 */
export {
  SUPPORTED_PROJECTS,
  TOTAL_RAISED_ALL,
  ACHIEVEMENT_RATE,
  SUPPORTED_PROJECTS_LABEL,
  TOTAL_RAISED_LABEL,
  ACHIEVEMENT_RATE_LABEL,
  formatOkuYen,
} from './site-stats';

// ===== Z4 信頼性 =====
export const LP_TRUST = {
  /** 2026-12-01 t iku指示: 実績はKAMOファンディング単独（443件／約16.68億円／93.7%）に統一 */
  countLabel: SUPPORTED_PROJECTS_LABEL,
  countNote: '2026年10月31日現在（KAMOファンディング単独）',
  rateLabel: ACHIEVEMENT_RATE_LABEL,
  // 2026-11-22 t iku指示: 93.7%はKAMOファンディング単独。平均とは書かない
  rateNote: 'KAMOファンディングの目標達成率',
  raisedLabel: TOTAL_RAISED_LABEL,
  raisedNote: 'KAMOファンディングの累計支援金額',
  /**
   * 2026-11-08 t iku指示: 実績数値には定義を添え、確認済みの値だけを載せる。
   *   未確定の「伴走プロジェクト数」は表示しない（実績準備中も置かない）。
   * 2026-11-21 t iku指示: 集計期間（直近5年間）を明記。内訳の説明はバナー側にだけ足す。
   * 2026-11-22 t iku指示: バナーと同じ注記（両サービス合算・内訳・KAMO単独の93.7%）に統一。
   */
  source: `${STATS_PERIOD_NOTE}${STATS_DEFINITION}`,
} as const;

// ===== Z3.4 選ばれる5つの理由（2026-12-04 t iku指示） =====
/**
 * 2026-12-04 t iku指示「KAMOファンディングが選ばれる5つの理由」。
 *   配置＝FVと実績の直後・成功事例より前（共感→興味→信頼）。
 *
 * 🔴 書いてよいのは**サイト内で確認できる支援だけ**。各項目の根拠は item ごとのコメントに残す。
 *    - 期間「約4か月」＝ site-fees.ts の SUPPORT_PERIOD_LABEL（トップの既存表記と同じ値）。
 *      新しい月数・回数・人数は作らない。
 *    - 支援の中身＝ LP_SUPPORT（支援内容・掲載までの流れ）／/menu のプラン内容／/lp の説明会内容。
 *    - 他社との比較は書かない（事実の裏取りができないため）。
 */
export const LP_REASONS = {
  heading: 'KAMOファンディングが選ばれる5つの理由',
  /** 2文に分けて置く（社名や語句の途中で折れないようにする） */
  leadLines: [
    'クラウドファンディングの掲載だけではなく、挑戦者の事業成長まで。',
    'KAMOファンディングが伴走する理由を、5つにまとめました。',
  ],
  items: [
    {
      no: '01',
      icon: 'kamo-icon-clock',
      // 根拠: 約4か月＝site-fees.ts SUPPORT_PERIOD_LABEL（LP_SUPPORT.servicesNote・LP_CARDS①と同じ表現）
      //       担当アドバイザー＝トップ最終CTAの注記「経験豊富なアドバイザーが対応します」＋/menu の各プランの面談
      //       企画から公開・期間終了まで＝LP_SUPPORT.lead
      title: '約4か月間、担当アドバイザーが伴走',
      body:
        '掲載が決まってから公開、期間終了までの約4か月間、担当アドバイザーが隣で走ります。企画設計・ページ制作・集客を、掲載までの流れに沿って段階ごとに整理するので、初めてのクラウドファンディングでも一人で抱え込まずに進められます。',
    },
    {
      no: '02',
      icon: 'kamo-icon-pen',
      // 根拠: /lp 説明会「企画の立て方」（何を、誰に、どう届けるか）／LP_SUPPORT.services「企画設計」
      //       「まだ企画が固まっていなくても大丈夫です」（LP_SUPPORT.ctaBody）／
      //       /menu フルサポート・エンタープライズ「ページ下書き」
      title: '企画段階から、一緒にかたちにする',
      body:
        '「何を、誰に、どう届けるか」が固まっていない段階から相談できます。企画の骨格、目標金額と期間の置き方を一緒に整理し、ページの下書きや文章づくりまで支援します。',
    },
    {
      no: '03',
      icon: 'kamo-icon-gift',
      // 根拠: LP_SUPPORT.services「リターン設計」／/lp 説明会「目標金額とリターン設計」
      //       （無理のない目標金額・リターンの種類と価格・スポンサー／VIP設計）／/menu「VIP設計」
      title: '応援したくなるリターンを一緒に設計',
      body:
        '支援してくれる人が選びやすいように、無理のない目標金額とセットで、リターンの種類と価格の組み合わせを一緒に組み立てます。高額支援につながるスポンサー・VIPの設計まで相談できます。',
    },
    {
      no: '04',
      icon: 'kamo-icon-megaphone',
      // 根拠: LP_SUPPORT.services「集客」（公開前から応援してくれる人を集める準備）／
      //       /lp 説明会「応援を集める考え方」（公開前に味方を増やす）／
      //       /menu フルサポート「公開前後の戦略支援」「LIVE登壇・Voicy紹介」
      title: '公開前から応援してくれる人を増やす',
      body:
        '公開してから知らせるのでは、支援は広がりません。公開前に味方を増やし、告知の計画を立てるところから始めます。プランに応じて、LIVE配信やVoicyでの紹介など、KAMOファンディングの媒体を使った発信もできます。',
    },
    {
      no: '05',
      icon: 'kamo-icon-users',
      // 根拠: LP_EMPATHY「「資金調達」ではなく「最初のファンづくり」」／LP_STEPS「最初のお客様と出会う」／
      //       /menu ヒーロー「資金調達だけでなく、認知拡大とファンづくりへ」「次の挑戦につながる関係づくり」／
      //       ページdescription「先行販売、ファンづくりまで…伴走します」
      title: '資金調達の先の、ファンづくりまで',
      body:
        'クラウドファンディングは、資金を集めるだけの手段ではありません。支援してくれた人が最初のお客様になり、次の商品や次の挑戦を応援してくれるファンになります。終了後も続く関係づくりまで見据えて、一緒にプロジェクトをつくります。',
    },
  ],
  /** t iku指定の文言（そのまま・句点の位置で2行にする）。セクション末尾に置く */
  closingLines: [
    'クラウドファンディングの成功だけでなく、',
    'あなたの挑戦のその先を見据えたサポートを。',
  ],
  cta: '無料診断を申し込む',
  ctaNote: `オンライン・${CONSULT_MINUTES}分・診断無料`,
  ctaHref: CONSULT_URL,
} as const;

// ===== Z4.8 ブランド価値（2026-12-04 t iku指示・優先順位8＝最後の仕上げ） =====
/**
 * ブランドメッセージ＋5つの価値＋締めの一文。
 *
 * 🔴 文言は t iku 指定のまま（一字も変えない）。
 *    メッセージと締めは句点・読点の位置で2行に分けて置く。
 * 🔴 事業成長モデル（STEP1〜4）はページ前半の LP_STEPS が担う。
 *    ここにも同じ図解を置くと「同じことを2つ並べる」ことになるため、
 *    このセクションは「宣言＋価値＋締め」に絞る（重複を避ける方針は 2026-12-04 の指示）。
 * 🔴 新しく数値・実績は書かない。
 */
export const LP_BRAND = {
  messageLines: [
    'クラファンで、お金を集めるだけではない。',
    'あなたの未来を、一緒につくる仲間を集める。',
  ],
  /** 価値の見出し（h3）。t iku 指定の5項目をそのまま並べる */
  valuesHeading: '5つの価値',
  values: [
    '可能性を広げる',
    'ファン・顧客獲得',
    '可能性の検証',
    '挑戦者と応援者をつなぐ',
    '先の事業成長を見据える',
  ],
  /**
   * t iku 指定の締め。1文のまま置くが、スマホ390pxで「ゴールで／はなく」のように
   * 語中で折れないよう、読点の位置で2行に分けられるようにしている（PCはつないで1行）。
   */
  closingLines: ['クラウドファンディングは、ゴールではなく、', '新しい未来へのスタートです。'],
  closing: 'クラウドファンディングは、ゴールではなく、新しい未来へのスタートです。',
} as const;

// ===== Z3.5 成功事例への案内（2026-11-22 t iku指示: 実績の直後に追加） =====
/**
 * 事例の本文・画像・金額は src/lib/success-cases.ts が正。
 * ここでは「どの事例を、どの分野名で出すか」だけを持つ（数値は直書きしない）。
 */

/**
 * カテゴリー絞り込みのID（2026-12-04 t iku指示・追加）。
 * 🔴 分類名は表示用のラベルであり、金額・写真・本文の出典は success-cases.ts。
 */
export type LpSuccessCategory = 'all' | 'personal' | 'store' | 'product' | 'book';

/**
 * 2026-12-04 t iku指示:
 * 高額事例3件はそのまま残し、身近な3件を追加する。
 *   ・goto01      … 41歳の会社員が世界テニス選手権へ（2,417,000円）
 *   ・fujita01    … 石垣島に腸揉みサロンを開く（2,260,500円）
 *   ・tominaga01  … 筆跡診断士として仕事をはじめる（2,168,000円）
 * 金額は success-cases.ts の raised をそのまま表示する（ここには書かない）。
 */
export const LP_SUCCESS = {
  heading: '成功事例',
  /** 2行に分けて読ませる（1行だと日本語が不自然な位置で折り返すため） */
  leadLines: [
    '新商品、店舗開業、出版、個人の挑戦。',
    'あなたに近い挑戦の記録から、実現までの道のりを見てください。',
  ],
  lead: '新商品、店舗開業、出版、個人の挑戦。あなたに近い挑戦の記録から、実現までの道のりを見てください。',
  cta: '成功事例を見る',
  href: '/success',
  /** 2026-11-22 t iku指示: 事例の下に相談ボタンを置き、カレンダー予約へ統一 */
  consultCta: '自分の企画も無料で診断する',
  consultNote: `オンライン・${CONSULT_MINUTES}分・診断無料`,
  /** 絞り込みタブ（この順に表示。「すべて」は先頭） */
  filters: [
    { id: 'all', label: 'すべて' },
    { id: 'personal', label: '個人の挑戦' },
    { id: 'store', label: '店舗開業' },
    { id: 'product', label: '新商品' },
    { id: 'book', label: '出版' },
  ],
  items: [
    { slug: 'tenmeikaika', label: '新商品', category: 'product' },
    { slug: 'akahoshi', label: '店舗開業', category: 'store' },
    { slug: 'nakajima01', label: '出版', category: 'book' },
    // ▼ 2026-12-04 追加（身近な3件）
    { slug: 'goto01', label: '個人の挑戦', category: 'personal' },
    { slug: 'fujita01', label: '店舗開業', category: 'store' },
    { slug: 'tominaga01', label: '個人の挑戦', category: 'personal' },
  ],
  /** カード内の見出し（数値そのものは success-cases.ts から出す） */
  cardLabels: {
    goal: '目標',
    raised: '支援総額',
    supporters: '支援者',
    more: '詳しく見る',
  },
} as const;

// ===== Z3.55 挑戦者交流会バナー（2026-11-22 t iku指示） =====
/**
 * 成功事例の直後・支援内容の前に置く横長バナー。
 * 画像は t iku 支給の 2172×724 を 1600×533（JPEG q85）に縮小したもの。
 * 🔴 置き場所・リンク先（/real-seminar）・alt は t iku 指定。文言（キャプション）以外は足さない。
 */
export const LP_EVENT = {
  eyebrow: 'EVENT',
  image: '/lp/challenger-meetup-20261122.jpg',
  imageAlt: 'KAMOファンディング 挑戦者交流会・鴨頭嘉人参加会',
  caption: '挑戦者交流会・鴨頭嘉人参加会の様子',
  href: '/real-seminar',
  /** 実際の画像寸法（レイアウトシフト防止のため width/height に渡す） */
  width: 1600,
  height: 533,
} as const;

// ===== セクションの英字小見出し（2026-11-22 t iku指示のデザイン統一） =====
/**
 * 「英字の小見出し＋和文の大見出し＋金の罫線」で全セクションを揃えるための飾り文字。
 * 🔴 本文・数値・CTAの文言ではない（表示位置の目印だけ）。和文の見出しは各セクションの既存文言のまま。
 */
export const LP_SECTION_LABELS = {
  reasons: 'REASONS',
  cases: 'SUCCESS STORIES',
  faq: 'FAQ',
  event: 'EVENT',
  support: 'SUPPORT',
  hub: 'ENTRANCE',
  // 2026-12-04 心理導線の並べ替え: 共感が独立セクションになったため英字ラベルを追加（飾り文字のみ）
  empathy: 'EMPATHY',
  trust: 'TRACK RECORD',
  final: 'START',
  form: 'CONTACT',
  steps: 'GROWTH',
  // 2026-12-04 ブランド価値セクション（飾り文字のみ）
  brand: 'BRAND',
} as const;

// ===== Z3.6 支援内容・掲載までの流れ・費用（2026-11-22 t iku承認） =====
/**
 * 🔴 掲載手数料・期間は src/lib/site-fees.ts の定数から組み立てる（直書き禁止）。
 *    手数料は利用規約 第4条と一致（総支援金額の20%・税別・その他の費用は無料）。
 *    有償サポートは料金メニュー（/menu）のプランから選ぶ（価格の正は pricing-plans.ts）。
 *    決済手数料5%は掲載手数料20%に含まれる（別途上乗せの書き方はしない）。
 */
export const LP_SUPPORT = {
  heading: '支援内容・掲載までの流れ・費用',
  lead: '掲載が決まったあとも、企画から公開、期間終了まで一緒に走ります。',
  servicesHeading: '支援内容',
  services: [
    {
      icon: 'kamo-icon-pen',
      title: '企画設計',
      body: '誰に何を届けるか、目標金額と期間を一緒に設計します。',
    },
    {
      icon: 'kamo-icon-gift',
      title: 'リターン設計',
      body: '支援してくれる人が選びやすいリターンを組み立てます。',
    },
    {
      icon: 'kamo-icon-monitor',
      title: 'ページ制作',
      body: '想いと企画が伝わるプロジェクトページを作ります。',
    },
    {
      icon: 'kamo-icon-megaphone',
      title: '集客',
      body: '公開前から、応援してくれる人を集める準備を進めます。',
    },
  ],
  servicesNote: `この4つを、公開までの${SUPPORT_PERIOD_LABEL}間いっしょに進めます。`,

  /** 費用ブロックの下に置く告知（2026-11-22 t iku指示・黒×金で装飾） */
  eventNote: {
    title: 'ビジネス交流会・鴨頭嘉人特別参加会',
    place: '池袋開催・懇親会は有料です',
  },
  /**
   * 2026-11-22 t iku指示: 主導線は事業資金づくり診断が先。4ステップに並べ替える。
   * 🔴 説明会の所要時間（分数）は書かない（新形式の所要時間が未確定のため）。
   *    事業資金づくり診断の分数は CONSULT_MINUTES を参照する。
   */
  flowHeading: '掲載までの流れ',
  flow: [
    {
      title: '事業資金づくり診断',
      body: `企画内容・目標金額・必要な準備を、${CONSULT_MINUTES}分の無料診断（オンライン）で整理します。`,
    },
    {
      title: '無料掲載説明会',
      body: '掲載の仕組みと進め方を、オンラインの説明会でご案内します（参加費無料）。',
    },
    {
      title: '掲載申込・企画準備',
      body: '企画設計・リターン設計・ページ制作まで、公開に向けて一緒に進めます。',
    },
    {
      title: 'プロジェクト公開',
      body: '公開後も、期間終了まで伴走します。',
    },
  ],
  flowNote: '※正式掲載には無料掲載説明会への参加が必要です。',
  feeHeading: '費用',
  /** 2026-12-03 t iku指示: 費用の箇所から料金メニュー（/menu）へ飛べるようにする */
  feeLink: { label: '料金メニューで詳しく見る', href: '/menu' },
  fees: [
    {
      label: '掲載手数料',
      value: `支援総額の${PLATFORM_FEE_LABEL}（${PLATFORM_FEE_TAX_LABEL}）`,
      note: `${PAYMENT_FEE_INCLUDED_NOTE}。プロジェクトの掲載時にかかり、手数料に対する消費税が別途かかります。`,
    },
    {
      label: 'その他の費用',
      value: '無料',
      note: '掲載にあたってのその他の費用はかかりません。',
    },
    {
      label: '有償サポート',
      // 2026-12-03 t iku指示: 料金メニュー（/menu）で価格が決まったので「個別にお見積もり」を廃止
      value: `料金メニューのプランから選択（${SPOT_PLAN_PRICE.toLocaleString('ja-JP')}円〜）`,
      note: '必要な場合のみ。プランごとの料金と内容は料金メニューに掲載しています。',
      href: '/menu',
    },
    {
      label: '無料診断・無料説明会',
      value: '参加費無料',
      note: '診断・説明会では費用はかかりません。',
    },
  ],
  /**
   * 2026-11-22 t iku指示: 費用の直後に置く唯一のCTA（これ以上セクションを増やさない）。
   * ボタンの行き先は 事業資金づくり診断=カレンダー予約 / 説明会=日程。
   */
  ctaHeading: 'あなたの企画を、実現への一歩に。',
  ctaBody:
    'クラファンが初めてでも大丈夫です。企画内容や目標金額、必要な準備について、一緒に整理しましょう。',
  ctaConsult: '実現したい企画がある方',
  ctaConsultNote: 'オンライン・診断無料',
  ctaSeminar: 'まずは仕組みや進め方を知りたい方',
  ctaSeminarNote: 'オンライン・参加無料',
  ctaSeminarHref: '/seminar-info#schedule',
} as const;

// ===== Z5 最終CTA / Z6 追従CTA =====
/**
 * Z5 最終CTA。
 * 補足文の所要時間は仕様書§7が「30分」だが、実際の予約枠は CONSULT_MINUTES=45 のため
 * page.tsx 側で定数から組み立てる（PM判断 2026-10-27・t ikuさん確認中）。
 */
export const LP_FINAL = {
  cta: 'まずは無料診断から →',
} as const;

export const LP_FOLLOW = {
  pc: '無料診断を申し込む →',
  sp: '無料診断はこちら',
} as const;

// ===== 相談フォーム（§10）=====
export const LP_FORM = {
  /**
   * 2026-11-22 t iku指示: フォームは残し、位置づけを「予約前の質問窓口」に変える。
   * 送信処理（/api/consult）は変更しない。
   */
  heading: '日時を決める前に質問したい方はこちら',
  lead: '日時が決まっていなくても、まず質問だけ送れます。',
  submit: 'この内容で送信する',
  submitting: '送信中…',
  consent: 'プライバシーポリシーに同意します',
  doneHeading: 'お申し込みありがとうございます',
  doneBody:
    '内容を受け付けました。確認メールをお送りしましたので、ご確認ください。担当者より、最短24時間以内にご連絡します。',
} as const;
