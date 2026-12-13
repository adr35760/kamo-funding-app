/**
 * /advisor-training（アドバイザー養成講座 第1期）申込フォームの入力仕様。
 *
 * 画面（AdvisorTrainingForm）とAPI（/api/advisor-training）の**両方**が
 * この1ファイルを参照する。片方だけ変えると「画面では通るのにAPIが弾く」
 * 状態になるため、選択肢・上限・検証はここに置く（/contact・/consult と同じ方針）。
 */
import {
  ADVISOR_PAYMENT_METHODS_LABEL,
  ADVISOR_SITUATIONS,
  isAdvisorPaymentMethod,
  isAdvisorSituation,
  type AdvisorPaymentMethod,
  type AdvisorSituation,
} from './advisor-training-content';

export const ADVISOR_NAME_MAX = 100;
export const ADVISOR_COMPANY_MAX = 120;
export const ADVISOR_PHONE_MAX = 30;
export const ADVISOR_REASON_MAX = 2000;

/** 画面から送られてくる値 */
export interface AdvisorTrainingInput {
  name: string;
  email: string;
  phone: string;
  company: string;
  situation: string;
  /** 関わりたい理由（任意） */
  reason: string;
  /** お支払い方法（card = クレジットカード一括／bank = 銀行振込） */
  paymentMethod: string;
  agree: boolean;
}

export interface AdvisorTrainingValue {
  name: string;
  email: string;
  phone: string;
  company: string;
  situation: AdvisorSituation;
  reason: string;
  paymentMethod: AdvisorPaymentMethod;
  agree: true;
}

/** メールアドレスの形式チェック（他のフォームと同じ緩さ＝弾きすぎない） */
export function isEmailLike(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
}

/**
 * 電話番号の緩いチェック。
 * 数字が10桁以上あることだけ見る（ハイフン・括弧・+81 は許す）。
 * 携帯の090/080 も固定電話も、市外局番の書き方も人によって違うため、
 * 厳密なパターンで弾くと正しい番号を落とす。
 */
export function isPhoneLike(value: string): boolean {
  const digits = value.replace(/[^0-9]/g, '');
  return digits.length >= 10 && digits.length <= 15;
}

/**
 * 入力の検証。エラー文言はフォーム上部にそのまま出るので、
 * 「どの欄を直せばよいか」が分かる日本語で返す。
 */
export function validateAdvisorTraining(
  body: Partial<AdvisorTrainingInput>
): { ok: true; value: AdvisorTrainingValue } | { ok: false; errors: string[] } {
  const errors: string[] = [];

  const name = String(body.name ?? '').trim();
  const email = String(body.email ?? '').trim();
  const phone = String(body.phone ?? '').trim();
  const company = String(body.company ?? '').trim();
  const situation = String(body.situation ?? '').trim();
  const reason = String(body.reason ?? '').trim();
  const paymentMethod = String(body.paymentMethod ?? '').trim();
  const agree = body.agree === true;

  if (!name) errors.push('お名前を入力してください');
  else if (name.length > ADVISOR_NAME_MAX) {
    errors.push(`お名前が長すぎます（${ADVISOR_NAME_MAX}文字以内）`);
  }

  if (!email) errors.push('メールアドレスを入力してください');
  else if (email.length > 254) errors.push('メールアドレスが長すぎます');
  else if (!isEmailLike(email)) errors.push('メールアドレスの形式が正しくありません');

  if (!phone) errors.push('電話番号を入力してください');
  else if (phone.length > ADVISOR_PHONE_MAX) {
    errors.push(`電話番号が長すぎます（${ADVISOR_PHONE_MAX}文字以内）`);
  } else if (!isPhoneLike(phone)) {
    errors.push('電話番号は数字10桁以上で入力してください（例: 090-1234-5678）');
  }

  if (!company) {
    errors.push('会社名または屋号を入力してください（個人でご参加の場合は「個人」とご記入ください）');
  } else if (company.length > ADVISOR_COMPANY_MAX) {
    errors.push(`会社名または屋号が長すぎます（${ADVISOR_COMPANY_MAX}文字以内）`);
  }

  if (!situation) errors.push('現在の状況を選択してください');
  else if (!isAdvisorSituation(situation)) {
    errors.push(`現在の状況は「${ADVISOR_SITUATIONS.join('・')}」から選択してください`);
  }

  if (reason.length > ADVISOR_REASON_MAX) {
    errors.push(`関わりたい理由が長すぎます（${ADVISOR_REASON_MAX}文字以内）`);
  }

  if (!paymentMethod) errors.push('お支払い方法を選択してください');
  else if (!isAdvisorPaymentMethod(paymentMethod)) {
    errors.push(`お支払い方法は「${ADVISOR_PAYMENT_METHODS_LABEL}」から選択してください`);
  }

  if (!agree) errors.push('個人情報の取り扱いへの同意が必要です');

  if (errors.length > 0) return { ok: false, errors };

  return {
    ok: true,
    value: {
      name,
      email,
      phone,
      company,
      situation: situation as AdvisorSituation,
      reason,
      paymentMethod: paymentMethod as AdvisorPaymentMethod,
      agree: true,
    },
  };
}
