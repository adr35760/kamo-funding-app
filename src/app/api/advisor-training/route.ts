import { NextRequest, NextResponse } from 'next/server';
import {
  sendAdvisorTrainingAdminNotification,
  sendAdvisorTrainingConfirmationEmail,
} from '@/lib/email';
import { validateAdvisorTraining, type AdvisorTrainingInput } from '@/lib/advisor-training-shared';
import { advisorBankAccountRows } from '@/lib/advisor-bank-account';

/**
 * POST /api/advisor-training
 *
 * クラウドファンディングアドバイザー養成講座 第1期（/advisor-training）の申込先。
 *
 * 🔴 設計方針（/api/contact と同じ）:
 *   1. **サーバー側でも必須検証する**。ブラウザの required は外せるので、
 *      クライアントの検証だけでは「必須」の意味が無い。
 *   2. **DBは用意しない**。申込は控えメール（申込者）＋社内アラート（info@）の
 *      メール2系統で完結させる（テーブル未作成のまま本番で受けられなくなる事態を避ける）。
 *      申込の一覧が要るようになったら、この下に best-effort の insert を足す。
 *   3. 両方のメールが失敗した時だけエラーを返す（＝申込が消えたことを黙って成功にしない）。
 *   4. **お支払い方法（カード一括／銀行振込）は必須**。振込先の口座は控えメールにだけ載せ、
 *      社内アラートには「銀行振込＝入金待ち」と出して入金確認の取りこぼしを防ぐ。
 */

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function POST(request: NextRequest) {
  let body: Partial<AdvisorTrainingInput>;
  try {
    body = (await request.json()) as Partial<AdvisorTrainingInput>;
  } catch {
    return NextResponse.json(
      { ok: false, errors: ['送信内容を読み取れませんでした。画面を再読み込みしてお試しください'] },
      { status: 400 }
    );
  }

  // 1) サーバー側の必須検証（クライアントと同じ規則を共有）
  const validated = validateAdvisorTraining(body);
  if (!validated.ok) {
    return NextResponse.json({ ok: false, errors: validated.errors }, { status: 400 });
  }
  const value = validated.value;

  // 2) メール送信（控えメール＋社内アラート）
  const receivedAt = new Date().toLocaleString('ja-JP', { timeZone: 'Asia/Tokyo' });
  const mailInput = {
    name: value.name,
    email: value.email,
    phone: value.phone,
    company: value.company,
    situation: value.situation,
    reason: value.reason,
    paymentMethod: value.paymentMethod,
  };

  const [confirmation, notification] = await Promise.all([
    sendAdvisorTrainingConfirmationEmail(mailInput),
    sendAdvisorTrainingAdminNotification(mailInput, receivedAt),
  ]);

  if (!confirmation.success) {
    console.error('[api/advisor-training] 控えメール送信失敗:', confirmation.error);
  }
  if (!notification.success) {
    console.error('[api/advisor-training] 社内アラート送信失敗:', notification.error);
  }

  if (!confirmation.success && !notification.success) {
    return NextResponse.json(
      {
        ok: false,
        errors: [
          '送信できませんでした。通信状況をご確認のうえ、もう一度お試しください。解決しない場合は info@local-creation.com へ直接メールをお送りください',
        ],
      },
      { status: 502 }
    );
  }

  // 控えメールだけ失敗した場合は「届いた」と伝えつつ、画面で直接メールの案内を出す
  //
  // 🔴 振込先の口座は、送信が成功したこの応答でだけ返す（銀行振込を選んだ場合）。
  //    公開ページの HTML / JS には口座を入れないため、完了画面はこの応答を受け取って表示する。
  return NextResponse.json({
    ok: true,
    confirmationSent: confirmation.success,
    bankAccount: value.paymentMethod === 'bank' ? advisorBankAccountRows() : null,
  });
}
