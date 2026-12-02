/**
 * 料金・サポートプラン（/menu）の表示データ。
 *
 * 2026-12-02 t iku がチャットに添付した原稿（kamo-pricing.html）を正とする。
 * 🔴 金額・条件を直すときは **このファイルだけ** を書き換える
 *    （ページ・比較表・シミュレーションの3か所がここを参照している）。
 */

/** 明細作成費（固定）。シミュレーションにも同じ値を加算する */
export const DETAIL_SHEET_FEE = 3300;

/** 掲載・決済費用の率（支援総額に対して）。税の扱いで2通り出す */
export const PLATFORM_FEE_RATE = 0.2;
export const PLATFORM_FEE_RATE_WITH_TAX = 0.22;

export interface ConsultPlan {
  name: string;
  price: number;
  /** 料金の下に出る補足（掲載・決済費用の別途表記など） */
  sub: string;
  /** 誰向けかのひとこと */
  tagline: string;
  features: string[];
  featured?: boolean;
}

export const CONSULT_PLANS: ConsultPlan[] = [
  {
    name: 'スポットコンサル',
    price: 55000,
    sub: '90分の個別相談',
    tagline: '課題をピンポイントで相談',
    features: ['オンライン・電話相談', '企画や集客に関する助言'],
  },
  {
    name: 'セルフプラン',
    price: 220000,
    sub: '掲載・決済費用20％別途',
    tagline: '自分で制作・拡散を進める方向け',
    features: ['関係者への説明', 'ページ下書き支援', 'リターン企画会議', '原則2回の面談', 'レポート拡散支援'],
  },
  {
    name: 'フルサポートプラン',
    price: 385000,
    sub: '掲載・決済費用20％別途',
    tagline: '企画から終了後まで伴走を希望する方',
    features: [
      '企画・商品戦略',
      'ページ下書き・リターン設計',
      '最低5回の面談',
      '公開前後の戦略支援',
      'LIVE登壇・Voicy紹介',
      '経営者との交流・専門家紹介',
    ],
    featured: true,
  },
];

export interface OfficePlan {
  name: string;
  price: number;
  tagline: string;
  features: string[];
}

export const OFFICE_PLANS: OfficePlan[] = [
  {
    name: '事務局スポット',
    price: 55000,
    tagline: '基本業務を依頼したい方',
    features: ['リターン企画1回', '登録代行', 'LIVE手配・参加 最大2回', '画像制作なし'],
  },
  {
    name: '事務局サポート',
    price: 110000,
    tagline: '日々の運営を任せたい方',
    features: ['リターン企画2回・登録代行', 'お礼メール代行', 'LIVE手配・参加 最大3回', 'リターン日程調整', '画像15点まで'],
  },
  {
    name: '事務局フルサポート',
    price: 165000,
    tagline: '幅広く実務を任せたい方',
    features: ['事務局サポートの基本業務', 'ページ制作補助', 'LIVE手配・参加 最大5回', '管理表作成・配信補助', '画像15点まで'],
  },
];

/** プラン比較表（横並び3列） */
export const COMPARISON_ROWS: { label: string; values: [string, string, string] }[] = [
  { label: '税込料金', values: ['55,000円', '220,000円', '385,000円'] },
  { label: '面談', values: ['90分×1回', '原則2回', '最低5回'] },
  { label: 'ページ下書き支援', values: ['—', '○', '○'] },
  { label: 'リターン企画', values: ['個別相談', '○', '○'] },
  { label: '公開前後の戦略面談', values: ['—', '—', '○'] },
  { label: 'LIVE・Voicy紹介、専門家紹介', values: ['—', '—', '○'] },
];

export const COMPARISON_HEAD = ['サポート内容', 'スポット', 'セルフ', 'フル'];

/** その他の制作・運用費用 */
export const PRICING_OPTIONS: { label: string; value: string }[] = [
  { label: 'トップ画像', value: '5,500円' },
  { label: 'リターン画像・追加画像', value: '4,400円' },
  { label: 'セルフ追加面談', value: '33,000円' },
  { label: '明細作成', value: '3,300円' },
  { label: 'ホームページ制作', value: '168,000円' },
  { label: 'お知らせ機能追加', value: '20,000円' },
  { label: 'アクセス解析追加', value: '30,000円' },
  { label: '追加ページ制作', value: '33,000円' },
  { label: 'LP制作（1ページ）', value: '110,000円' },
  { label: 'ドメイン・サーバー費用', value: '5,500円' },
  { label: 'LINE・メルマガ初期導入', value: '80,000円' },
  { label: 'マーケティング ライト', value: '200,000円' },
  { label: 'マーケティング スタンダード', value: '450,000円' },
  { label: 'BASEショップ制作', value: '175,000円' },
  { label: 'Facebook広告運用', value: '広告実費＋運用費20％' },
];

export const PRICING_FAQ: { q: string; a: string }[] = [
  {
    q: '初めてでも相談できますか？',
    a: '初回相談は無料です。相談後に実施の有無を決めていただけます。',
  },
  {
    q: '目標金額は保証されますか？',
    a: '達成を保証するサービスではありません。',
  },
  {
    q: '途中で中止・取り下げをした場合は？',
    a: '中止時のサポート費用は返金されません。掲載取り下げは原則不可で、取り下げ時は33,000円の費用が発生します。',
  },
  {
    q: '直接受け取った支援金やリターンの条件は？',
    a: '期間中の直接現金支援は代理決済が必要です。ページから外部サイトへ誘導して販売することはできません。リターンは定価以下で提供してください。',
  },
  {
    q: '追加ミーティングや制作費は？',
    a: 'セルフプランの追加面談は1回33,000円。フルプランは追加相談の内容に応じて対応し、事務局を追加契約した場合は追加面談3回まで無料です。画像・動画等は別途費用がかかる場合があります。',
  },
];

/** 円表記（1,234円） */
export function yen(n: number): string {
  return `${Math.round(n).toLocaleString('ja-JP')}円`;
}
