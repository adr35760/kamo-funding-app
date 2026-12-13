/**
 * /advisor-training（クラウドファンディングアドバイザー養成講座 第1期）の文言・数値。
 *
 * 🔴 このページは t iku 指示（2026-12-13・Spark 経由）で新設。
 *    - 価格・定員・日程・締め切りは **このファイルの ADVISOR_COURSE だけ**に書く。
 *      JSX 側に数字を直書きしない（変えるときはここ1行）。
 *    - 実績数値は既存の定数から取る。2サービス合算（577件／約19.5億円）は
 *      トップFVと同じ基準なので LP_HERO_STATS を参照し、KAMO単独（443件／
 *      約16.68億円／93.7%）は site-stats.ts を参照する（二重管理しない）。
 *
 * 🔴 語句の禁止（業務提供誘引販売と読まれる形を避けるため。2026-12-13 t iku 指示）:
 *    「収入」「副収入」「稼げる」「案件を紹介します」「アドバイザーになれます」は
 *    このページの原稿で使わない。唯一の例外は、景品表示・勧誘の誤解を避けるために
 *    必ず添える否定文 NOTICE_NO_GUARANTEE（「活動や収入を保証するものではありません」）。
 *    **肩書きは修了後に渡すもので、募集の見返りにしない**（本文で約束しない）。
 *
 * 🔴 決済が未確定のあいだは、申込ボタンを ADVISOR_CTA_LABEL_PENDING のまま置く。
 *    確定したら ADVISOR_PAYMENT_STATUS を 'confirmed' にする1行だけで差し替わる。
 */
import { REWARD_CONFIG } from './reward-calc';
import {
  ACHIEVEMENT_RATE_LABEL,
  KAMO_RAISED_LABEL,
  STATS_PERIOD,
  SUPPORTED_PROJECTS_LABEL,
  TOTAL_RAISED_LABEL,
} from './site-stats';

/**
 * 2サービス合算（直近5年）の実績はトップFVと同じ基準・同じ数値。
 * 数値の定義はトップ側（top-lp-content.ts の LP_HERO_STATS）に1つだけ置き、
 * このページはそれを参照する。
 */
import { LP_HERO_STATS } from './top-lp-content';

/** 講座の基本情報（金額・定員・日程・締め切り） */
export const ADVISOR_COURSE = {
  name: 'クラウドファンディングアドバイザー養成講座',
  term: '第1期',
  /** ページ見出し（h1）とメタタイトルで共有 */
  title: 'クラウドファンディングアドバイザー養成講座 第1期',
  /** 開講（1月中旬・年は翌年） */
  startsOn: '2027年1月中旬',
  /** 期間 */
  duration: '半年',
  /** 定員 */
  capacity: 10,
  /** 受講料（税込・円） */
  feeYen: 220_000,
  /** 一次締め */
  firstDeadline: '2026年12月26日（土）',
} as const;

/**
 * 検索エンジンへの公開可否。
 *
 * 🔴 2026-12-22 の公開時に true にする（ナビへの掲載も同じタイミングで判断する）。
 *    false のあいだは metadata の robots で noindex を返す（URLは開ける＝プレビュー可能）。
 */
export const ADVISOR_INDEXABLE = false;

/** 「220,000円」 */
export const ADVISOR_FEE_LABEL = `${ADVISOR_COURSE.feeYen.toLocaleString('ja-JP')}円`;
/** 「220,000円（税込）」 */
export const ADVISOR_FEE_TAX_LABEL = `${ADVISOR_FEE_LABEL}（税込）`;
/** 「定員10名」 */
export const ADVISOR_CAPACITY_LABEL = `定員${ADVISOR_COURSE.capacity}名`;

/* ------------------------------------------------------------------ *
 * 決済ステータス（未確定 → 確定の差し替えはここだけ）
 * ------------------------------------------------------------------ */

export type AdvisorPaymentStatus = 'pending' | 'confirmed';

/**
 * 決済の確定状況。
 * 'pending'  : 決済方法が未確定。申込ボタンは「決済のご案内を追って送ります」。
 * 'confirmed': 決済方法が確定。ボタン文言と完了画面の案内を差し替える。
 */
export const ADVISOR_PAYMENT_STATUS: AdvisorPaymentStatus = 'pending';

export const ADVISOR_CTA_LABEL_PENDING = '申込む（決済のご案内を追って送ります）';
/** 確定後のボタン文言（決済手段が決まったらここを実際の文言に直す） */
export const ADVISOR_CTA_LABEL_CONFIRMED = '申込む（クレジットカード決済へ進む）';

/** 申込ボタンの文言 */
export function advisorCtaLabel(): string {
  return ADVISOR_PAYMENT_STATUS === 'confirmed'
    ? ADVISOR_CTA_LABEL_CONFIRMED
    : ADVISOR_CTA_LABEL_PENDING;
}

/** ボタン直下の注記（決済が未確定のあいだだけ出す） */
export const ADVISOR_PAYMENT_PENDING_NOTE =
  '決済方法は現在確定作業中です。お申し込みいただいた方に、決済のご案内をあらためてメールでお送りします（この時点ではお支払いは発生しません）。';

/** 送信完了画面の次の一歩（決済ステータスで出し分ける） */
export function advisorPaymentNextStep(): string {
  return ADVISOR_PAYMENT_STATUS === 'confirmed'
    ? 'お申し込みの控えをメールでお送りしました。メールに記載の方法でお支払いをお願いします。'
    : 'お申し込みの控えをメールでお送りしました。決済方法が確定しだい、お支払いのご案内をあらためてメールでお送りします。';
}

/* ------------------------------------------------------------------ *
 * 本文
 * ------------------------------------------------------------------ */

/** ② 誰向け */
export const ADVISOR_TARGET = {
  heading: 'クラウドファンディングアドバイザーとして関わりたい方',
  lead:
    'クラウドファンディングの案件を、企画から公開・終了まで一緒に組み立てる立場を想定した講座です。',
  items: [
    '掲載の相談を受ける立場で、企画づくりから公開までを一緒に進めたい方',
    '自社や取引先の新しい挑戦を、クラウドファンディングで形にしたい方',
    '制作や集客の実務はあるが、クラウドファンディングの型を体系的に学んでいない方',
    'これから事業を始める・事業を広げるにあたり、資金調達の選択肢を増やしたい方',
  ],
  note: '実務経験の有無は問いません。半年間、毎回の課題を出しながら進めます。',
} as const;

/** ③ 学ぶこと（この順で4つ） */
export const ADVISOR_CURRICULUM = [
  {
    no: '01',
    name: '案件の見方',
    lead: '何を売るか、目標金額の逆算。',
    points: [
      '何を売るか（商品・体験・支援の設計）を決める手順',
      '目標金額の逆算（単価 × 件数 × 期間）',
      '掲載可否を判断する軸（実現可能性・市場・体制）',
    ],
  },
  {
    no: '02',
    name: '見積り',
    lead: `掲載${Math.round(REWARD_CONFIG.KAMO_PLATFORM_FEE_RATE * 100)}%とコンサル付き掲載の違い。`,
    points: [
      `掲載手数料${Math.round(REWARD_CONFIG.KAMO_PLATFORM_FEE_RATE * 100)}%（成果報酬）の考え方と、目標金額への織り込み方`,
      'コンサル付き掲載との違い（何が含まれ、どこが変わるか）',
      'リターン原価・送料・手数料を踏まえた見積りの作り方',
    ],
  },
  {
    no: '03',
    name: '進行',
    lead: '3か月の予約販売カレンダー。',
    points: [
      '3か月の予約販売カレンダーの組み方',
      '公開前・公開中・終了後のタスクの並べ方',
      '支援者への案内と更新のタイミング',
    ],
  },
  {
    no: '04',
    name: '支援者を集める型',
    lead: '誰に届けるかを決めて、順番に広げる。',
    points: [
      '既存の接点の棚卸し（誰が応援してくれそうか）',
      '告知の順番とチャネルの選び方',
      '公開初速のつくり方（応援者・関係者・地域）',
    ],
  },
] as const;

/** 「1月開講・半年・定員10名」（ヒーローの副見出し） */
export const ADVISOR_HERO_SUB = `1月開講・${ADVISOR_COURSE.duration}・${ADVISOR_CAPACITY_LABEL}`;

/** 「半年で扱う4つのテーマ」 */
export const ADVISOR_CURRICULUM_HEADING = `${ADVISOR_COURSE.duration}で扱う${ADVISOR_CURRICULUM.length}つのテーマ`;

/** ④ 実績（数値は既存定数のみ。直書きしない） */
export const ADVISOR_STATS = {
  /** 2サービス合算・直近5年（トップFVと同じ基準） */
  twoSite: LP_HERO_STATS.items,
  twoSiteNote: LP_HERO_STATS.note,
  /** KAMOファンディング単独 */
  kamo: [
    { label: '累計案件数', value: SUPPORTED_PROJECTS_LABEL },
    { label: '累計支援金額', value: TOTAL_RAISED_LABEL },
    { label: '目標達成率', value: ACHIEVEMENT_RATE_LABEL },
  ],
  /** 集計時点 */
  asOf: STATS_PERIOD,
  /**
   * 2つの基準を明示する定義文（両方の数値を出すので、どちらが合算かを必ず書く）。
   * 🔴 合算側は LP_HERO_STATS の数値、単独側は site-stats.ts の数値から組み立てる。
   */
  definition:
    `${LP_HERO_STATS.items[0].value}${LP_HERO_STATS.items[0].unit}・約${LP_HERO_STATS.items[1].value}${LP_HERO_STATS.items[1].unit}は` +
    'KAMOファンディングと未来の扉（サポート案件）の合算です。' +
    `${SUPPORTED_PROJECTS_LABEL}・${TOTAL_RAISED_LABEL}・${ACHIEVEMENT_RATE_LABEL}はKAMOファンディング単独の実績です。`,
  /** 🔴 必ず添える一文（t iku 指示） */
  pastResultNote: 'いずれも過去の結果です。',
} as const;

/** 実績バナーに出す3つの数値（先頭に「約」を補い、達成率の対象を明示する） */
export const ADVISOR_STATS_CARDS = [
  {
    value: `${LP_HERO_STATS.items[0].value}`,
    unit: LP_HERO_STATS.items[0].unit,
    label: '累計支援件数',
  },
  {
    value: `約${LP_HERO_STATS.items[1].value}`,
    unit: LP_HERO_STATS.items[1].unit,
    label: '累計支援総額',
  },
  {
    value: `${LP_HERO_STATS.items[2].value}`,
    unit: LP_HERO_STATS.items[2].unit,
    label: '目標達成率（KAMO単独）',
  },
] as const;

/** 集計の基準（見出しの「直近5年・2サイト合計」） */
export const ADVISOR_STATS_PERIOD_LABEL = '直近5年';
export const ADVISOR_STATS_SCOPE_LABEL = '2サイト合計';

/**
 * 実績見出しの数値部分。金額（約19.5億円）は行頭で「約」だけに割れないよう、
 * ページ側で改行禁止のspanに入れる（PC・スマホ共通）。
 */
export const ADVISOR_STATS_HEADLINE_COUNT = `${ADVISOR_STATS.twoSite[0].value}${ADVISOR_STATS.twoSite[0].unit}・`;
export const ADVISOR_STATS_HEADLINE_AMOUNT = `約${ADVISOR_STATS.twoSite[1].value}${ADVISOR_STATS.twoSite[1].unit}`;

/** 実績見出し全体（メタ情報などプレーンテキスト用） */
export const ADVISOR_STATS_HEADING = `${ADVISOR_STATS_PERIOD_LABEL}・${ADVISOR_STATS_SCOPE_LABEL}${ADVISOR_STATS_HEADLINE_COUNT}${ADVISOR_STATS_HEADLINE_AMOUNT}`;

/** ⑤ 受講の条件（表示順そのまま） */
export const ADVISOR_CONDITIONS = [
  { label: '受講料', value: ADVISOR_FEE_TAX_LABEL },
  { label: '一次締め', value: ADVISOR_COURSE.firstDeadline },
  { label: '開講', value: ADVISOR_COURSE.startsOn },
  { label: '期間', value: ADVISOR_COURSE.duration },
  { label: '定員', value: `${ADVISOR_COURSE.capacity}名` },
] as const;

/** 条件の補足（煽らない・実務的な案内だけ） */
export const ADVISOR_CONDITIONS_NOTES = [
  '定員に達した場合は、その時点で受付を終了し、次の期のご案内となります。',
  '開講日・開催時間の詳細は、お申し込みいただいた方に個別にご連絡します。',
  '修了後のアドバイザー表記（肩書き）は、講座を修了したのちに別途ご案内します。',
] as const;

/**
 * ⑦ 注意書き。
 * 🔴 1文目は t iku 指定の必須文（一字一句変えない）。
 */
export const NOTICE_NO_GUARANTEE = '受講後の活動や収入を保証するものではありません。';
export const ADVISOR_NOTICES = [
  NOTICE_NO_GUARANTEE,
  '本講座は、特定の業務の提供や取引の機会を提供するものではありません。',
  '講座の内容・日程・進め方は、状況により変更となる場合があります。',
] as const;

/** ⑧ 特商法表記の補足（既存の /tokushoho に本講座の行が無いため、このページで補う） */
export const ADVISOR_TOKUSHOHO_SUPPLEMENT = {
  heading: '本講座の販売条件',
  rows: [
    { label: '販売価格', value: `${ADVISOR_FEE_TAX_LABEL}` },
    { label: 'お支払い方法', value: '決済方法の確定後、本ページおよび申込完了メールでご案内します。' },
    { label: '役務の提供時期', value: `${ADVISOR_COURSE.startsOn}の開講から${ADVISOR_COURSE.duration}` },
    { label: 'キャンセル', value: 'お申し込み後のキャンセル・返金の条件は、キャンセルポリシーによります。' },
  ],
} as const;

/* ------------------------------------------------------------------ *
 * 申込フォーム（⑥）
 * ------------------------------------------------------------------ */

/** 「現在の状況」の選択肢 */
export const ADVISOR_SITUATIONS = [
  '会社員',
  '経営者・役員',
  '個人事業主・フリーランス',
  '団体・NPOの職員',
  '学生',
  'その他',
] as const;
export type AdvisorSituation = (typeof ADVISOR_SITUATIONS)[number];

export function isAdvisorSituation(value: string): value is AdvisorSituation {
  return (ADVISOR_SITUATIONS as readonly string[]).includes(value);
}

/** フォームの見出し・説明 */
export const ADVISOR_FORM = {
  heading: 'お申し込み',
  lead: '以下の項目をご記入のうえ、お申し込みください。折り返し、担当者からご連絡します。',
  submitNote: 'お申し込み内容は、本講座のご案内のためにのみ使用します。',
} as const;
