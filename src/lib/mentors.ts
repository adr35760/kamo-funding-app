/**
 * 挑戦者サポートメンター（トップページの一覧・/contact の選択UI）の唯一の情報源。
 *
 * 🔴 2026-12-03 t iku承認モックアップ（mentors-desktop / mentors-select / mentors-mobile）を
 *    実装したもの。**氏名・肩書・所属・プロフィールはすべて仮データ**（実在の人物ではない）。
 *    差し替えはこのファイル1つで済むようにしてある（顔写真は photo のパスだけ変える）。
 *    トップの一覧・/contact の選択肢・メール本文のメンター名はすべてここを参照する
 *    （ページ側に名前を直書きしない）。
 *
 * 顔写真: 今は public/mentors/person-placeholder.svg（人物シルエット）。
 *         実写真に差し替えるときは public/mentors/ に画像を置き、photo のパスを変える。
 */

export type MentorGroup = 'main' | 'sub';

/** 分野（/contact の絞り込みに使う）。表記は画面にそのまま出る */
export const MENTOR_AREAS = [
  '法務・許認可',
  '資金調達',
  '販売・集客',
  '経営管理',
  'AI・デジタル',
] as const;
export type MentorArea = (typeof MENTOR_AREAS)[number];

export interface Mentor {
  /** 画面の key・選択値に使う固定ID（表示名を変えても壊れない） */
  id: string;
  group: MentorGroup;
  /** 表示名 */
  name: string;
  /** 金の肩書チップ（例: 弁護士） */
  title: string;
  /** 所属の小さい行（例: 弁護士／かもめ総合法律事務所代表） */
  affiliation: string;
  /** 一覧のプロフィール（メインは2行程度、サブは一言） */
  profile: string;
  /** 顔写真のパス（public 配下） */
  photo: string;
  area: MentorArea;
}

const PLACEHOLDER_PHOTO = '/mentors/person-placeholder.svg';

/** メインメンター8名（4列×2段） */
export const MAIN_MENTORS: Mentor[] = [
  {
    id: 'main-sato',
    group: 'main',
    name: '佐藤 健一',
    title: '弁護士',
    affiliation: '弁護士／かもめ総合法律事務所代表',
    profile: '契約書・知財・資金調達の法務を支援。リスクを先回りで整理します。',
    photo: '/mentors/dummy-01.jpg',
    area: '法務・許認可',
  },
  {
    id: 'main-takahashi',
    group: 'main',
    name: '高橋 美咲',
    title: '弁理士',
    affiliation: '弁理士／あおぞら特許事務所所長',
    profile: '商標・特許の出願から活用まで。商品名と技術を守る戦略を設計。',
    photo: '/mentors/dummy-02.jpg',
    area: '法務・許認可',
  },
  {
    id: 'main-suzuki',
    group: 'main',
    name: '鈴木 大輔',
    title: '補助金・助成金',
    affiliation: '補助金活用アドバイザー／中小企業診断士',
    profile: '補助金・助成金の申請書づくりを伴走。採択後の実績報告まで支援します。',
    photo: '/mentors/dummy-03.jpg',
    area: '資金調達',
  },
  {
    id: 'main-tanaka',
    group: 'main',
    name: '田中 誠',
    title: '融資関連',
    affiliation: '融資コンサルタント／元地方銀行 融資担当',
    profile: '銀行・公庫への融資打診を支援。資金計画づくりも伴走します。',
    photo: '/mentors/dummy-04.jpg',
    area: '資金調達',
  },
  {
    id: 'main-ito',
    group: 'main',
    name: '伊藤 彩',
    title: 'LPデザイン',
    affiliation: 'Webデザイナー／LPディレクター',
    profile: '応援されるLPを、写真とコピーから設計します。',
    photo: '/mentors/dummy-05.jpg',
    area: '販売・集客',
  },
  {
    id: 'main-watanabe',
    group: 'main',
    name: '渡辺 翔',
    title: 'AI導入',
    affiliation: 'AI活用コンサルタント',
    profile: '企画づくりや業務の自動化にAIを活用。小さく試して定着させます。',
    photo: '/mentors/dummy-06.jpg',
    area: 'AI・デジタル',
  },
  {
    id: 'main-kobayashi',
    group: 'main',
    name: '小林 由紀',
    title: 'LINE構築',
    affiliation: 'LINE公式アカウント構築／ステップ配信認定',
    profile: 'LINEを支援者との関係づくりに。友だち追加から案内までの導線を構築。',
    photo: '/mentors/dummy-07.jpg',
    area: '販売・集客',
  },
  {
    id: 'main-kato',
    group: 'main',
    name: '加藤 直樹',
    title: 'WEB導線設計',
    affiliation: 'Webマーケター／導線設計',
    profile: '広告・SNS・LP・決済の導線を整理。離脱を減らす改善を提案します。',
    photo: '/mentors/dummy-08.jpg',
    area: 'AI・デジタル',
  },
];

/** サブメンター10名（5列×2段） */
export const SUB_MENTORS: Mentor[] = [
  {
    id: 'sub-yamaguchi',
    group: 'sub',
    name: '山口 恵子',
    title: '司法書士',
    affiliation: '司法書士／会社設立支援',
    profile: '会社設立・登記を最短で',
    photo: '/mentors/dummy-09.jpg',
    area: '法務・許認可',
  },
  {
    id: 'sub-morita',
    group: 'sub',
    name: '森田 隆',
    title: '税理士',
    affiliation: '税理士／みなと税理士事務所',
    profile: 'クラファン収益の税務処理',
    photo: '/mentors/dummy-10.jpg',
    area: '経営管理',
  },
  {
    id: 'sub-okada',
    group: 'sub',
    name: '岡田 修',
    title: '中小企業診断士',
    affiliation: '中小企業診断士',
    profile: '事業計画の数字を固める',
    photo: '/mentors/dummy-11.jpg',
    area: '経営管理',
  },
  {
    id: 'sub-ishii',
    group: 'sub',
    name: '石井 香織',
    title: '社会保険労務士',
    affiliation: '社会保険労務士',
    profile: '雇用・労務の不安を解消',
    photo: '/mentors/dummy-12.jpg',
    area: '経営管理',
  },
  {
    id: 'sub-fujita',
    group: 'sub',
    name: '藤田 亮',
    title: '公認会計士',
    affiliation: '公認会計士',
    profile: '資金繰り表の見える化',
    photo: '/mentors/dummy-13.jpg',
    area: '資金調達',
  },
  {
    id: 'sub-maeda',
    group: 'sub',
    name: '前田 拓也',
    title: '行政書士',
    affiliation: '行政書士',
    profile: '許認可申請をスムーズに',
    photo: '/mentors/dummy-14.jpg',
    area: '法務・許認可',
  },
  {
    id: 'sub-nakamura',
    group: 'sub',
    name: '中村 彩花',
    title: 'Web広告運用',
    affiliation: 'Web広告運用',
    profile: '少額予算で集客テスト',
    photo: '/mentors/dummy-15.jpg',
    area: '販売・集客',
  },
  {
    id: 'sub-kimura',
    group: 'sub',
    name: '木村 悠',
    title: '写真・動画制作',
    affiliation: '写真・動画制作',
    profile: '想いが伝わる写真と動画',
    photo: '/mentors/dummy-16.jpg',
    area: '販売・集客',
  },
  {
    id: 'sub-saito',
    group: 'sub',
    name: '斎藤 真理',
    title: 'プレスリリース・広報',
    affiliation: 'プレスリリース・広報',
    profile: 'メディア掲載を狙う発信',
    photo: '/mentors/dummy-17.jpg',
    area: '販売・集客',
  },
  {
    id: 'sub-shimizu',
    group: 'sub',
    name: '清水 和也',
    title: '商品開発・食品表示',
    affiliation: '商品開発・食品表示',
    profile: '商品化と食品表示の確認',
    photo: '/mentors/dummy-18.jpg',
    area: '販売・集客',
  },
];

export const ALL_MENTORS: Mentor[] = [...MAIN_MENTORS, ...SUB_MENTORS];

/** メンター名の集合（/api/contact のサーバー側検証で使う） */
export const MENTOR_NAMES: readonly string[] = ALL_MENTORS.map((m) => m.name);

export function isMentorName(value: string): boolean {
  return MENTOR_NAMES.includes(value);
}

/** 選択されたメンター名を、一覧の並び順（メイン→サブ）に整える */
export function orderMentorNames(names: readonly string[]): string[] {
  const set = new Set(names);
  return MENTOR_NAMES.filter((name) => set.has(name));
}

/** 1名の表示ラベル（メール本文用）: 「佐藤 健一（弁護士）」 */
export function mentorLabel(name: string): string {
  const mentor = ALL_MENTORS.find((m) => m.name === name);
  return mentor ? `${mentor.name}（${mentor.title}）` : name;
}

/** 選択されたメンター名をメール本文用の1行にする */
export function formatMentorList(names: readonly string[]): string {
  return orderMentorNames(names).map(mentorLabel).join('、');
}
