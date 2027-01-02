/**
 * 料金・サポートプラン（/menu）の表示データ。
 *
 * 2026-12-02 t iku がチャットに添付した原稿（kamo-pricing-v2.html）を正とする。
 * 🔴 金額・条件を直すときは **このファイルだけ** を書き換える
 *    （ページ・比較表・シミュレーションの3か所がここを参照している）。
 *
 * v2での変更点（2026-12-02）:
 *  - スポットコンサル 55,000円 → 33,000円（AIツール提供を追加）
 *  - エンタープライズプラン（個別見積）を追加 → プランは4つ
 *  - スポットからフル以上へ変更時に33,000円を控除（シミュレーションにも反映）
 */

/**
 * フルサポートの機能「（＊メンターはページ参照）」のリンク先（2026-12-18 t iku指示）。
 * メンター一覧の再表示にあわせ、紹介依頼ページへのリンクを付ける。
 */
export const MENTOR_REF_LABEL = '（＊メンターはページ参照）';
export const MENTOR_REF_HREF = '/contact?topic=mentor#mentor';

/** 明細作成費（固定）。シミュレーションにも同じ値を加算する */
export const DETAIL_SHEET_FEE = 3300;

/** スポットコンサルの料金（上位プラン変更時に控除する額） */
export const SPOT_PLAN_PRICE = 33000;

/**
 * 掲載・決済費用の率（支援総額に対して）。
 * 2026-12-02 t iku指示「決済費用は一律20％で計算なので枠は必要ありません」
 * → シミュレーションでは税の扱いの選択を廃止し、常に20%で計算する。
 */
export const PLATFORM_FEE_RATE = 0.2;

/**
 * カードの機能1行分。文字列はそのまま1項目、オブジェクトは見出し＋小項目
 * （例: 2027-01-02 t iku指示「AI設定（Muse）」＋ダッシュボード2つ）。
 */
export type PlanFeature = string | { label: string; sub: string[] };

export interface ConsultPlan {
  name: string;
  /** null = 個別見積 */
  price: number | null;
  /** 料金の下に出る補足（掲載・決済費用の別途表記など） */
  sub: string;
  /** 誰向けかのひとこと */
  tagline: string;
  features: PlanFeature[];
  featured?: boolean;
  /** エンタープライズ（紺の枠・個別見積） */
  enterprise?: boolean;
  /** カード内の注記（スポットの控除案内） */
  creditNote?: string;
  /** カード内の注記（実施中のキャンペーンなど） */
  promoNote?: string;
}

export const CONSULT_PLANS: ConsultPlan[] = [
  {
    name: 'スポットコンサル',
    price: SPOT_PLAN_PRICE,
    sub: 'オンライン個別相談',
    tagline: '課題をピンポイントで相談',
    features: ['クラファンページ作成AIツールを提供', 'オンライン面談', '企画・集客・VIP設計の助言'],
    creditNote: 'フルサポートプラン以上に変更の場合、33,000円を差し引き控除します。',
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
    // 2026-12-07 t iku指示: 385,000円 → 485,000円
    price: 485000,
    sub: '掲載・決済費用20％別途',
    tagline: '企画から終了後まで伴走を希望する方',
    features: [
      '企画・商品戦略',
      'ページ下書き・リターン設計',
      // 2026-12-07 t iku指示: 担当者1名の明記
      '最低5回の面談と担当者1名が付きます',
      '公開前後の戦略支援',
      'LIVE登壇・Voicy紹介',
      // 2026-12-07 t iku指示: 終了後のメンター紹介（メンターはページ参照）
      '終了後、サポートメンター17名を紹介（＊メンターはページ参照）',
      '経営者との交流・専門家紹介',
      // 2027-01-02 t iku指示: AI設定（Muse）とダッシュボード2つ
      {
        label: 'AI設定（Muse）',
        sub: ['顧客追客ダッシュボード', '支援者リスト連絡ダッシュボード'],
      },
    ],
    // 2027-01-02 t iku指示: 特別割引の一文（promoNote）は削除
    featured: true,
  },
  {
    name: 'エンタープライズプラン',
    price: null,
    // 2026-12-13: 料金の直下と二重に「個別見積」と出ていたので、補足は費用の案内に変えた
    sub: '掲載・決済費用は個別にご案内',
    tagline: '1,000万円以上を目指したい事業者専用プラン',
    features: [
      '企画・商品戦略',
      'ページ下書き・リターン設計',
      'VIP設計ミーティング',
      '毎週の個別MTG（生島担当）',
      '公開前後の戦略支援',
      'LIVE登壇・Voicy紹介',
      'PR TIMESプレスリリース1回配信',
      '経営者との交流・専門家紹介（17名）',
    ],
    enterprise: true,
  },
];

/**
 * 単発の相談メニュー（2026-12-07 t iku指示）。
 * 60分・15,000円（税込）。**いまクラウドファンディングを実施中の方**向け。
 * 申込は公式LINEから日程を確認する形（予約フォームは使わない）。
 * 🔴 LINEのURLは t iku から届いた公式アカウント（2026-12-07）。
 */
export const LINE_URL = 'https://lin.ee/VXnLjGu';

export const ANYTIME_CONSULT = {
  name: '60分クラファンなんでも相談',
  price: 15000,
  /** 料金の下の一行 */
  sub: 'オンライン個別相談',
  /** 補足（複数行） */
  lines: ['リアル開催も定期実施中'],
  /** 対象の注記 */
  note: '＊現在実施中の方のみ',
  cta: '日程の確認',
  href: LINE_URL,
  ctaHelp: '公式LINEで日程を調整します',
} as const;

/** 決済リンク1件分（2027-01-02 t iku指示） */
export interface PaymentItem {
  name: string;
  /** 表示する金額（一括＝税込料金、分割＝月額） */
  priceLabel: string;
  /** 補足（合計額・対象の注記など） */
  note?: string;
  /** Stripe Payment Link */
  url: string;
}

/** 支払い方法ごとのまとまり（一括払い／分割払い） */
export interface PaymentGroup {
  id: string;
  title: string;
  /** 見出し横の補足（例: 月額の継続課金） */
  sub?: string;
  items: PaymentItem[];
}

/**
 * メニュー表の下に並べる決済リンク（2027-01-02 t iku指示・7本）。
 * エンタープライズは個別見積のため無し。銀行振り込みはページ側に案内文だけ置く。
 */
export const PAYMENT_GROUPS: PaymentGroup[] = [
  {
    id: 'lump',
    title: '一括払い',
    items: [
      {
        name: 'スポットコンサル',
        priceLabel: '33,000円（税込）',
        url: 'https://buy.stripe.com/6oU9ATeGJ1dh1OG6mQfw400',
      },
      {
        name: 'セルフプラン',
        priceLabel: '220,000円（税込）',
        url: 'https://buy.stripe.com/bJe9ATdCF4pt8d44eIfw401',
      },
      {
        name: 'フルサポートプラン',
        priceLabel: '485,000円（税込）',
        url: 'https://buy.stripe.com/cNi3cv4253lpctk12wfw402',
      },
      {
        name: '60分クラファンなんでも相談',
        priceLabel: '15,000円（税込）',
        note: ANYTIME_CONSULT.note,
        url: 'https://buy.stripe.com/dRmbJ1fKNe0350S4eIfw403',
      },
    ],
  },
  {
    id: 'installment',
    title: '分割払い',
    sub: '月額の継続課金',
    items: [
      {
        name: 'スポットコンサル 分割2回',
        priceLabel: '月額16,500円',
        url: 'https://buy.stripe.com/4gM4gz7eh2hl3WOcLefw404',
      },
      {
        name: 'セルフプラン 分割3回',
        priceLabel: '月額73,333円',
        note: '合計219,999円',
        url: 'https://buy.stripe.com/9B628reGJ7BFbpgh1ufw405',
      },
      {
        name: 'フルサポートプラン 分割5回',
        priceLabel: '月額97,000円',
        url: 'https://buy.stripe.com/dRm4gz425aNRctk7qUfw406',
      },
    ],
  },
];

/**
 * 銀行振り込みの案内（2027-01-02 t iku指示: 支払い方法は一括・分割・銀行振り込みの3つ）。
 * 2027-01-02 追加指示: **銀行振り込みは一括払いのみ**・口座番号を掲載。
 * 口座の正は 2026-12-28 の請求書（PayPay銀行 ビジネス営業部 普通 6887472 ド）ローカルクリエーション）。
 */
export const BANK_TRANSFER = {
  title: '銀行振り込み',
  sub: '一括払いのみ',
  account: {
    bank: 'PayPay銀行',
    branch: 'ビジネス営業部',
    type: '普通',
    number: '6887472',
    holder: 'ド）ローカルクリエーション',
  },
  note: 'お振込みの前に、お問い合わせフォームからご連絡ください。振込手数料はご負担でお願いします。',
} as const;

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

/** プラン比較表（横並び4列） */
export const COMPARISON_HEAD = ['サポート内容', 'スポット', 'セルフ', 'フル', 'エンタープライズ'];

export const COMPARISON_ROWS: { label: string; values: [string, string, string, string] }[] = [
  { label: '税込料金', values: ['33,000円', '220,000円', '485,000円', '個別見積'] },
  { label: '対象', values: ['個別相談', '自主運営', '伴走支援', '1,000万円以上を目指す事業者'] },
  { label: '面談', values: ['オンライン面談', '原則2回', '最低5回', '毎週（生島担当）'] },
  { label: 'クラファンページ作成AIツール', values: ['提供', '—', '—', '—'] },
  { label: 'ページ下書き・リターン設計', values: ['企画の助言', '○', '○', '○'] },
  { label: 'VIP設計', values: ['助言', '—', '—', 'ミーティング'] },
  { label: '公開前後の戦略支援', values: ['—', '—', '○', '○'] },
  { label: 'LIVE登壇・Voicy紹介', values: ['—', '—', '○', '○'] },
  { label: 'PR TIMESプレスリリース', values: ['—', '—', '—', '1回配信'] },
  { label: '経営者との交流・専門家紹介', values: ['—', '—', '○', '○（17名の専門家）'] },
];

export const COMPARISON_NOTE =
  '「—」は当該プランで明記していない内容です。エンタープライズの掲載・決済費用は個別見積時にご確認ください。' +
  '掲載のみの利用も相談可能です。掲載のみの料金は個別にご確認ください。セルフ・フルプランの掲載・決済費用は支援総額の20％です。';

/**
 * ヒーローの説明文（「ご提案します。」の下）に添える2行（2027-01-02 t iku指示）。
 * 最初はコンサルティングプランの見出し下に置いたが、ヒーローへ移動（同日再指示・msg 1000024742064）。
 * ※の文言は原文どおり。※1は t iku の原文「オプションに、…までの一連の獲得まで」のまま入れている。
 * 「この5年間で423件獲得」はフルコンサルの件数（2027-01-02 t iku確認）。サイトの443件・577件とは別の数字。
 */
export const HERO_SUB_NOTES = [
  '※オプションに、掲載説明会→個別相談→クロージングまでの一連の獲得まで',
  '※この5年間で423件獲得のスキームをお伝えします。',
] as const;

/** シミュレーションの注記（原稿の文面） */
export const SIMULATION_NOTE =
  '原価・送料・広告・カード決済等の追加費用は含みません。実際の請求額とは異なる場合があります。' +
  'スポット費用の控除は支払済み分を今後の費用から差し引くもので、既払費用は概算残額に含めていません。';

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

/**
 * シミュレーションの「オプション追加1〜3」で選べる項目。
 * 下の「その他の制作・運用費用」表のうち金額が固定のものから選ぶ
 * （明細作成は明細作成費として常に加算、Facebook広告運用は実費＋運用費のため除外）。
 */
export const SIMULATION_OPTIONS: { label: string; price: number }[] = PRICING_OPTIONS
  .filter((o) => o.label !== '明細作成' && o.label !== 'Facebook広告運用')
  .map((o) => ({ label: o.label, price: Number(o.value.replace(/[^0-9]/g, '')) }));

export const PRICING_FAQ: { q: string; a: string }[] = [
  {
    q: '初めてでも相談できますか？',
    a: '初回相談は無料です。相談後に実施の有無を決めていただけます。',
  },
  {
    q: 'スポットコンサルから上位プランに変更できますか？',
    a: 'フルサポートプランまたはエンタープライズプランに変更する場合は、支払済みの33,000円を差し引き控除します。',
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
