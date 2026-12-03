/**
 * 事業資金づくり診断の予約前アンケート（/consult）の入力仕様。
 *
 * 画面（ConsultForm）とAPI（/api/consult-booking）の**両方**がこの1ファイルを参照する。
 * 選択肢・上限・検証を片方だけ変えると「画面では通るのにAPIが弾く」状態になるため、
 * 必ずここに置く。
 *
 * 2026-12-04 t iku指示（申し込みの心理的ハードルを下げる改修）:
 *   必須は「お名前・メールアドレス・挑戦したいことのカテゴリー」の3つだけ。
 *   企画／希望金額／その他の相談事項／年齢／性別は任意（未入力のまま送信できる）。
 *
 * 🔴 年齢・性別は任意だが、DB（consult_bookings）の age / gender は NOT NULL。
 *    未入力は null で送り、保存側で DROP NOT NULL のSQLを1本実行してもらう。
 *    （supabase/migration-consult-form-optional-2026-12-04.sql）
 */

/** 性別の選択肢（任意項目。回答しづらい人のために「その他」を置く） */
export const CONSULT_GENDERS = ['女性', '男性', 'その他'] as const;
export type ConsultGender = (typeof CONSULT_GENDERS)[number];

/**
 * 現在の状況（任意）。
 * 無料診断の対象は「これから挑戦したい方」のみ。画面からは外し、
 * 未指定なら「これから挑戦したい」として扱う（実施中の方は /menu へ案内）。
 * 旧画面のキャッシュ（実施中を選択して送信）も弾かないよう、値は受け付ける。
 */
export const CONSULT_STATUSES = ['これから挑戦したい', '実施中'] as const;
export type ConsultStatus = (typeof CONSULT_STATUSES)[number];

/** 無料診断の対象外（＝有償のご案内になる）状態 */
export const CONSULT_PAID_STATUS: ConsultStatus = '実施中';

/** 未指定時に保存する状況 */
export const CONSULT_DEFAULT_STATUS: ConsultStatus = 'これから挑戦したい';

/**
 * 挑戦したいことのカテゴリー（必須・8択／2026-12-04 t iku指定の文言そのまま）。
 */
export const CONSULT_IDEA_CATEGORIES = [
  '新商品、新サービス',
  '店舗開業',
  '出版',
  'イベント',
  '新規事業',
  '個人の夢や挑戦',
  'その他',
  'まだ具体的に決まっていない',
] as const;
export type ConsultIdeaCategory = (typeof CONSULT_IDEA_CATEGORIES)[number];

/** 年齢の許容範囲（入力された場合だけ検証する） */
export const CONSULT_AGE_MIN = 18;
export const CONSULT_AGE_MAX = 120;

/** アイディア・企画の上限（LP相談フォームの500字より広く取る。長文の企画説明を落とさない） */
export const CONSULT_IDEA_MAX = 2000;

/** 希望金額の上限（「100万円」「300万〜500万円」等の自由記入を想定） */
export const CONSULT_AMOUNT_MAX = 100;

/** その他の相談事項の上限 */
export const CONSULT_OTHER_MAX = 2000;

/** 画面から送られてくる値 */
export interface ConsultBookingInput {
  name: string;
  /** 任意。未入力なら空文字 */
  gender: string;
  /** 任意。未指定なら CONSULT_DEFAULT_STATUS */
  status: string;
  /** 任意。未入力なら空文字 */
  age: string | number;
  email: string;
  /** 必須：挑戦したいことのカテゴリー */
  category: string;
  /** 任意：現在考えている企画やアイデア */
  idea: string;
  /** 任意：希望する調達金額 */
  amount: string;
  /** 任意：その他の相談事項 */
  other: string;
  agree: boolean;
  /** 流入元（既定 'consult'） */
  source?: string;
}

export interface ConsultBookingValue {
  name: string;
  /** 未入力は null（DBに null を入れる） */
  gender: ConsultGender | null;
  status: ConsultStatus;
  /** 未入力は null（DBに null を入れる） */
  age: number | null;
  email: string;
  category: ConsultIdeaCategory;
  idea: string;
  amount: string;
  other: string;
  agree: true;
  source: string;
}

export function isConsultGender(value: string): value is ConsultGender {
  return (CONSULT_GENDERS as readonly string[]).includes(value);
}

export function isConsultStatus(value: string): value is ConsultStatus {
  return (CONSULT_STATUSES as readonly string[]).includes(value);
}

export function isConsultIdeaCategory(value: string): value is ConsultIdeaCategory {
  return (CONSULT_IDEA_CATEGORIES as readonly string[]).includes(value);
}

/** メールアドレスの形式チェック（相談フォームと同じ緩さ＝弾きすぎない） */
export function isEmailLike(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
}

/**
 * 入力の検証。エラー文言はフォーム上部にそのまま出るので、
 * 「どの欄を直せばよいか」が分かる日本語で返す。
 */
export function validateConsultBooking(
  body: Partial<ConsultBookingInput>
): { ok: true; value: ConsultBookingValue } | { ok: false; errors: string[] } {
  const errors: string[] = [];

  const name = String(body.name ?? '').trim();
  const genderRaw = String(body.gender ?? '').trim();
  const statusRaw = String(body.status ?? '').trim();
  const ageRaw = String(body.age ?? '').trim();
  const email = String(body.email ?? '').trim();
  const category = String(body.category ?? '').trim();
  const idea = String(body.idea ?? '').trim();
  const amount = String(body.amount ?? '').trim();
  const other = String(body.other ?? '').trim();
  const agree = body.agree === true;
  const source = String(body.source ?? '').trim() || 'consult';

  if (!name) errors.push('お名前を入力してください');
  if (name.length > 100) errors.push('お名前が長すぎます（100文字以内）');

  if (!email) errors.push('メールアドレスを入力してください');
  else if (email.length > 254) errors.push('メールアドレスが長すぎます');
  else if (!isEmailLike(email)) errors.push('メールアドレスの形式が正しくありません');

  if (!category) errors.push('挑戦したいことのカテゴリーを選んでください');
  else if (!isConsultIdeaCategory(category)) {
    errors.push('カテゴリーは選択肢から選んでください');
  }

  // 任意項目：入力があるときだけ形式を見る（未入力は通す）
  let gender: ConsultGender | null = null;
  if (genderRaw) {
    if (!isConsultGender(genderRaw)) errors.push('性別は「女性・男性・その他」から選択してください');
    else gender = genderRaw;
  }

  let age: number | null = null;
  if (ageRaw) {
    const n = Number(ageRaw);
    if (!Number.isInteger(n) || n < CONSULT_AGE_MIN || n > CONSULT_AGE_MAX) {
      errors.push(`年齢は${CONSULT_AGE_MIN}〜${CONSULT_AGE_MAX}の数字で入力してください`);
    } else {
      age = n;
    }
  }

  let status: ConsultStatus = CONSULT_DEFAULT_STATUS;
  if (statusRaw) {
    if (!isConsultStatus(statusRaw)) {
      errors.push('現在の状況は「これから挑戦したい・実施中」から選択してください');
    } else {
      status = statusRaw;
    }
  }

  if (idea.length > CONSULT_IDEA_MAX) {
    errors.push(`現在考えている企画やアイデアは${CONSULT_IDEA_MAX}文字以内で入力してください`);
  }
  if (amount.length > CONSULT_AMOUNT_MAX) {
    errors.push(`希望する調達金額は${CONSULT_AMOUNT_MAX}文字以内で入力してください`);
  }
  if (other.length > CONSULT_OTHER_MAX) {
    errors.push(`その他の相談事項は${CONSULT_OTHER_MAX}文字以内で入力してください`);
  }

  if (!agree) errors.push('プライバシーポリシーへの同意が必要です');

  if (errors.length > 0) return { ok: false, errors };

  return {
    ok: true,
    value: {
      name,
      gender,
      status,
      age,
      email,
      category: category as ConsultIdeaCategory,
      idea,
      amount,
      other,
      agree: true,
      source,
    },
  };
}
