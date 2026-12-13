/**
 * 振込先（銀行口座）— **サーバー専用モジュール**。
 *
 * 🔴 ここはクライアントコンポーネントから import しないこと。
 *    口座番号は「申込フォーム送信後の完了画面」と「控えメール」にだけ出し、
 *    公開ページの HTML / JS には載せない（2026-12-13 t iku 指示・Spark 指定）。
 *    完了画面へは /api/advisor-training の応答（送信成功時のみ）で渡す。
 *
 * 参照してよいのは次の2か所だけ:
 *   - src/app/api/advisor-training/route.ts（応答に載せる行を作る）
 *   - src/lib/email.ts（控えメールの本文に載せる）
 */
export interface AdvisorBankAccount {
  bank: string;
  /** 金融機関コード（振込画面で銀行を選ぶときに使う） */
  bankCode?: string;
  branch: string;
  /** 店番号（支店コード） */
  branchCode?: string;
  type: string;
  number: string;
  holder: string;
}

/** 口座情報の表示行（完了画面・控えメールで同じ順・同じラベルを使う） */
export interface AdvisorBankAccountRow {
  label: string;
  value: string;
}

/**
 * 口座番号を環境変数から読む。
 *
 * 🔴 このリポジトリは **公開リポジトリ**（adr35760/kamo-funding-app）。
 *    口座番号をソースに書いて push すると、ページに出さなくても GitHub 経由で
 *    世界中から読めてしまい、「公開ページに載せない」という指定の意味が無くなる。
 *    そのため実値は Vercel の環境変数 `ADVISOR_BANK_ACCOUNT_NUMBER`（サーバー専用）に置き、
 *    ソースには置かない（RESEND_API_KEY 等と同じ扱い。AI_TOOL_PASSWORD の前例に倣う）。
 *
 * 未設定・形式不正のときは null を返し、完了画面と控えメールは
 * 「振込先は担当者からお送りします」という案内に自動で切り替わる（存在しない口座を出さない）。
 */
function readAccountNumber(): string | null {
  const raw = (process.env.ADVISOR_BANK_ACCOUNT_NUMBER || '').trim();
  if (!raw) return null;
  // 全角数字・空白・ハイフン混入を許容する（管理画面からのコピペ対策）
  const digits = raw
    .replace(/[０-９]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replace(/[^0-9]/g, '');
  if (digits.length !== 7) {
    console.error(
      `[advisor-bank-account] ADVISOR_BANK_ACCOUNT_NUMBER の形式が不正です（数字7桁のはずが${digits.length}桁）。振込先は表示しません`
    );
    return null;
  }
  return digits;
}

const ADVISOR_ACCOUNT_NUMBER = readAccountNumber();

/**
 * 振込先（2026-12-13 受領・t iku → Spark 経由）。
 * 銀行名・支店・種別・名義は公開情報なのでコードに置き、**口座番号だけ**を環境変数から取る。
 */
export const ADVISOR_BANK_ACCOUNT: AdvisorBankAccount | null = ADVISOR_ACCOUNT_NUMBER
  ? {
      bank: 'PayPay銀行',
      bankCode: '0033',
      branch: 'ビジネス営業部',
      branchCode: '005',
      type: '普通預金',
      number: ADVISOR_ACCOUNT_NUMBER,
      holder: 'ド）ローカルクリエーション',
    }
  : null;

export function advisorBankAccountRows(
  account: AdvisorBankAccount | null = ADVISOR_BANK_ACCOUNT
): AdvisorBankAccountRow[] {
  if (!account) return [];
  const rows: AdvisorBankAccountRow[] = [
    { label: '金融機関名', value: account.bank },
    { label: '支店名', value: account.branch },
    { label: '預金種別', value: account.type },
    { label: '口座番号', value: account.number },
    { label: '口座名義', value: account.holder },
  ];
  if (account.bankCode) rows.splice(1, 0, { label: '金融機関コード', value: account.bankCode });
  if (account.branchCode) rows.splice(3, 0, { label: '店番号', value: account.branchCode });
  return rows;
}
