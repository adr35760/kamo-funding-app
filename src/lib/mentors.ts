/**
 * 挑戦者サポートメンター（トップページの一覧・/contact の選択UI・ポートレートPDF）の
 * 唯一の情報源。
 *
 * 🔴 2026-12-03 t iku承認モックアップ（mentors-desktop / mentors-select / mentors-mobile）を
 *    実装したもの。**氏名・肩書・所属・プロフィールはすべて仮データ**（実在の人物ではない）。
 *    差し替えはこのファイル1つで済むようにしてある（顔写真は photo のパスだけ変える）。
 *    トップの一覧・/contact の選択肢・メール本文・PDFポートレートはすべてここを参照する
 *    （ページ側に名前を直書きしない）。
 *
 * 2026-12-18 t iku指示:
 *  - 区分を設けず、全18名を「挑戦者サポートメンター」として統一。
 *  - 各メンターの「私がお役に立てること」は3行（help）。PDFと画面で同じ内容を出す。
 *  - 1名1ページのポートレートPDFは public/mentors/pdf/<id>.pdf
 *    （打ち出し用に scripts/generate-mentor-pdfs.py で生成する）。
 *
 * 顔写真: public/mentors/dummy-01.jpg 〜 dummy-18.jpg（400×500）。
 *         メール用の軽量版は public/mentors/portrait/ に同じファイル名で置く。
 *         実写真に差し替えるときは public/mentors/ に画像を置き、photo のパスを変える
 *         （PDFを出し直すときは scripts/generate-mentor-pdfs.py を実行する）。
 */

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
  /** 表示名 */
  name: string;
  /** 肩書（例: 弁護士） */
  title: string;
  /** 所属の小さい行（例: 弁護士／かもめ総合法律事務所代表） */
  affiliation: string;
  /** 専門領域（絞り込みにも使う） */
  area: MentorArea;
  /** 私がお役に立てること（3行）。PDFポートレートと画面で同じ内容を使う */
  help: [string, string, string];
  /** 一覧のプロフィール（仮データ。概要の1文） */
  profile: string;
  /** 顔写真のパス（public 配下） */
  photo: string;
  /** 1名1ページのポートレートPDF（public 配下） */
  pdf: string;
  /**
   * サンプル（ダミー）のメンバーか。true のとき「ダミー」バッジと
   * 現在調整中の注記を出す（2026-12-29 実データのアイ子魔女さんを追加したため）。
   * 実データのメンバーは省略（undefined）。
   */
  sample?: boolean;
}

/** 挑戦者サポートメンター（並び順は一覧・選択UI・メールで共通。2026-12-29 時点 19名＝実データ1＋サンプル18） */
export const MENTORS: Mentor[] = [
  // 2026-12-29 t iku指示: 実データの1人目（アイ子魔女さん）を追加。
  {
    id: 'aiko-majo',
    name: 'アイ子魔女',
    title: '鑑定歴20年・2万人超の霊能占い師',
    affiliation: '占い空間ウエストウィッチ',
    area: '経営管理',
    help: [
      '霊視・チャネリングによる個人鑑定',
      '仕事・人間関係・人生の悩みの整理',
      'クラファン682％達成の経験共有',
    ],
    profile: '鑑定歴20年・2万人超の霊能占い師。クラファン682％達成の経験を共有します。',
    photo: '/mentors/aiko-majo.jpg',
    pdf: '/mentors/pdf/aiko-majo.pdf',
  },
  {
    id: 'main-sato',
    sample: true,
    name: '佐藤 健一',
    title: '弁護士',
    affiliation: '弁護士／かもめ総合法律事務所代表',
    area: '法務・許認可',
    help: [
      '契約書・知財・資金調達の法務を支援',
      'リスクを先回りで整理し対策を提案',
      '挑戦のスピードを落とさない体制づくり',
    ],
    profile: '契約書・知財・資金調達の法務を支援。リスクを先回りで整理します。',
    photo: '/mentors/dummy-01.jpg',
    pdf: '/mentors/pdf/main-sato.pdf',
  },
  {
    id: 'main-takahashi',
    sample: true,
    name: '高橋 美咲',
    title: '弁理士',
    affiliation: '弁理士／あおぞら特許事務所所長',
    area: '法務・許認可',
    help: [
      '商標・特許の出願から活用まで支援',
      '商品名と技術を守る戦略を設計',
      '知財を競争力に変える方向づけ',
    ],
    profile: '商標・特許の出願から活用まで。商品名と技術を守る戦略を設計。',
    photo: '/mentors/dummy-02.jpg',
    pdf: '/mentors/pdf/main-takahashi.pdf',
  },
  {
    id: 'main-suzuki',
    sample: true,
    name: '鈴木 大輔',
    title: '補助金・助成金',
    affiliation: '補助金活用アドバイザー／中小企業診断士',
    area: '資金調達',
    help: [
      '補助金・助成金の申請書づくりを伴走',
      '採択後の実績報告までしっかり支援',
      '使える制度の見極めと計画づくり',
    ],
    profile: '補助金・助成金の申請書づくりを伴走。採択後の実績報告まで支援します。',
    photo: '/mentors/dummy-03.jpg',
    pdf: '/mentors/pdf/main-suzuki.pdf',
  },
  {
    id: 'main-tanaka',
    sample: true,
    name: '田中 誠',
    title: '融資関連',
    affiliation: '融資コンサルタント／元地方銀行 融資担当',
    area: '資金調達',
    help: [
      '銀行・公庫への融資打診を支援',
      '返済計画まで見据えた資金計画づくり',
      '事業計画と金融機関のつなぎ役',
    ],
    profile: '銀行・公庫への融資打診を支援。資金計画づくりも伴走します。',
    photo: '/mentors/dummy-04.jpg',
    pdf: '/mentors/pdf/main-tanaka.pdf',
  },
  {
    id: 'main-ito',
    sample: true,
    name: '伊藤 彩',
    title: 'LPデザイン',
    affiliation: 'Webデザイナー／LPディレクター',
    area: '販売・集客',
    help: [
      '応援されるLPを写真とコピーで設計',
      '伝わる言葉と見せ方の整理',
      '申込みにつながるページ改善',
    ],
    profile: '応援されるLPを、写真とコピーから設計します。',
    photo: '/mentors/dummy-05.jpg',
    pdf: '/mentors/pdf/main-ito.pdf',
  },
  {
    id: 'main-watanabe',
    sample: true,
    name: '渡辺 翔',
    title: 'AI導入',
    affiliation: 'AI活用コンサルタント',
    area: 'AI・デジタル',
    help: [
      '企画づくりにAIを安全に活用',
      '面倒な業務の自動化を小さく試す',
      '現場に定着する使い方の設計',
    ],
    profile: '企画づくりや業務の自動化にAIを活用。小さく試して定着させます。',
    photo: '/mentors/dummy-06.jpg',
    pdf: '/mentors/pdf/main-watanabe.pdf',
  },
  {
    id: 'main-kobayashi',
    sample: true,
    name: '小林 由紀',
    title: 'LINE構築',
    affiliation: 'LINE公式アカウント構築／ステップ配信認定',
    area: '販売・集客',
    help: [
      'LINEを支援者との関係づくりに活用',
      '友だち追加から案内までの導線構築',
      '配信の内容とタイミングの設計',
    ],
    profile: 'LINEを支援者との関係づくりに。友だち追加から案内までの導線を構築。',
    photo: '/mentors/dummy-07.jpg',
    pdf: '/mentors/pdf/main-kobayashi.pdf',
  },
  {
    id: 'main-kato',
    sample: true,
    name: '加藤 直樹',
    title: 'WEB導線設計',
    affiliation: 'Webマーケター／導線設計',
    area: 'AI・デジタル',
    help: [
      '広告・SNS・LP・決済の導線を整理',
      '離脱を減らす改善策の提案',
      '数字で振り返る集客の仕組みづくり',
    ],
    profile: '広告・SNS・LP・決済の導線を整理。離脱を減らす改善を提案します。',
    photo: '/mentors/dummy-08.jpg',
    pdf: '/mentors/pdf/main-kato.pdf',
  },
  {
    id: 'sub-yamaguchi',
    sample: true,
    name: '山口 恵子',
    title: '司法書士',
    affiliation: '司法書士／会社設立支援',
    area: '法務・許認可',
    help: [
      '会社設立・登記を最短で進める段取り',
      '必要書類の準備と確認をサポート',
      '設立後に必要な手続きの整理',
    ],
    profile: '会社設立・登記を最短で',
    photo: '/mentors/dummy-09.jpg',
    pdf: '/mentors/pdf/sub-yamaguchi.pdf',
  },
  {
    id: 'sub-morita',
    sample: true,
    name: '森田 隆',
    title: '税理士',
    affiliation: '税理士／みなと税理士事務所',
    area: '経営管理',
    help: [
      'クラファン収益の税務処理を整理',
      '確定申告前に確認したいポイント',
      '税務の不安を早めに解消',
    ],
    profile: 'クラファン収益の税務処理',
    photo: '/mentors/dummy-10.jpg',
    pdf: '/mentors/pdf/sub-morita.pdf',
  },
  {
    id: 'sub-okada',
    sample: true,
    name: '岡田 修',
    title: '中小企業診断士',
    affiliation: '中小企業診断士',
    area: '経営管理',
    help: [
      '事業計画の数字を固める支援',
      '売上と費用の見通しづくり',
      '説得力のある計画書への整理',
    ],
    profile: '事業計画の数字を固める',
    photo: '/mentors/dummy-11.jpg',
    pdf: '/mentors/pdf/sub-okada.pdf',
  },
  {
    id: 'sub-ishii',
    sample: true,
    name: '石井 香織',
    title: '社会保険労務士',
    affiliation: '社会保険労務士',
    area: '経営管理',
    help: [
      '雇用・労務の不安を解消',
      '就業規則や働き方の点検',
      'スタッフが安心して働ける環境づくり',
    ],
    profile: '雇用・労務の不安を解消',
    photo: '/mentors/dummy-12.jpg',
    pdf: '/mentors/pdf/sub-ishii.pdf',
  },
  {
    id: 'sub-fujita',
    sample: true,
    name: '藤田 亮',
    title: '公認会計士',
    affiliation: '公認会計士',
    area: '資金調達',
    help: [
      '資金繰り表の見える化',
      '将来の資金不足を早めに把握',
      '融資・補助金の相談に使える数字',
    ],
    profile: '資金繰り表の見える化',
    photo: '/mentors/dummy-13.jpg',
    pdf: '/mentors/pdf/sub-fujita.pdf',
  },
  {
    id: 'sub-maeda',
    sample: true,
    name: '前田 拓也',
    title: '行政書士',
    affiliation: '行政書士',
    area: '法務・許認可',
    help: [
      '許認可申請をスムーズに',
      '必要書類と申請の流れを確認',
      '事業に必要な資格・手続きの整理',
    ],
    profile: '許認可申請をスムーズに',
    photo: '/mentors/dummy-14.jpg',
    pdf: '/mentors/pdf/sub-maeda.pdf',
  },
  {
    id: 'sub-nakamura',
    sample: true,
    name: '中村 彩花',
    title: 'Web広告運用',
    affiliation: 'Web広告運用',
    area: '販売・集客',
    help: [
      '少額予算で集客テスト',
      '広告の反応を見て改善',
      '無駄なく配信を続ける仕組みづくり',
    ],
    profile: '少額予算で集客テスト',
    photo: '/mentors/dummy-15.jpg',
    pdf: '/mentors/pdf/sub-nakamura.pdf',
  },
  {
    id: 'sub-kimura',
    sample: true,
    name: '木村 悠',
    title: '写真・動画制作',
    affiliation: '写真・動画制作',
    area: '販売・集客',
    help: [
      '想いが伝わる写真と動画づくり',
      '撮影前の構成や見せ方の相談',
      '支援者が共感するビジュアル制作',
    ],
    profile: '想いが伝わる写真と動画',
    photo: '/mentors/dummy-16.jpg',
    pdf: '/mentors/pdf/sub-kimura.pdf',
  },
  {
    id: 'sub-saito',
    sample: true,
    name: '斎藤 真理',
    title: 'プレスリリース・広報',
    affiliation: 'プレスリリース・広報',
    area: '販売・集客',
    help: [
      'メディア掲載を狙う発信の設計',
      'プレスリリースの書き方と送り方',
      '取材で伝えたいストーリーの整理',
    ],
    profile: 'メディア掲載を狙う発信',
    photo: '/mentors/dummy-17.jpg',
    pdf: '/mentors/pdf/sub-saito.pdf',
  },
  {
    id: 'sub-shimizu',
    sample: true,
    name: '清水 和也',
    title: '商品開発・食品表示',
    affiliation: '商品開発・食品表示',
    area: '販売・集客',
    help: [
      '商品化の進め方を確認',
      '食品表示のルールを点検',
      'リターン品の品質・安全の整理',
    ],
    profile: '商品化と食品表示の確認',
    photo: '/mentors/dummy-18.jpg',
    pdf: '/mentors/pdf/sub-shimizu.pdf',
  },
];

/**
 * 2026-12-18 t iku指示: 画面に出すメンターは12名。
 * データ（18名）は残し、一覧と紹介依頼の選択UIは先頭12名を表示する。
 */
export const DISPLAY_MENTOR_COUNT = 12;
export const DISPLAY_MENTORS: Mentor[] = MENTORS.slice(0, DISPLAY_MENTOR_COUNT);

/** メンター名の集合（/api/contact のサーバー側検証で使う） */
export const MENTOR_NAMES: readonly string[] = MENTORS.map((m) => m.name);

export function isMentorName(value: string): boolean {
  return MENTOR_NAMES.includes(value);
}

/** 選択されたメンター名を、一覧の並び順に整える */
export function orderMentorNames(names: readonly string[]): string[] {
  const set = new Set(names);
  return MENTOR_NAMES.filter((name) => set.has(name));
}

/** 1名の表示ラベル（メール本文用）: 「佐藤 健一（弁護士）」 */
export function mentorLabel(name: string): string {
  const mentor = MENTORS.find((m) => m.name === name);
  return mentor ? `${mentor.name}（${mentor.title}）` : name;
}

/** 選択されたメンター名をメール本文用の1行にする */
export function formatMentorList(names: readonly string[]): string {
  return orderMentorNames(names).map(mentorLabel).join('、');
}
