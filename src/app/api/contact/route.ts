import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase-admin';
import { sendContactConfirmationEmail, sendContactAdminNotification } from '@/lib/email';
import { validateContact, type ContactInput, type ContactValue } from '@/lib/contact-shared';

/**
 * POST /api/contact
 *
 * 質問・問い合わせ・取材依頼（/contact）の送信先。
 *
 * 🔴 設計方針（/api/consult と同じ）:
 *   1. **サーバー側でも必須検証する**。ブラウザの required は外せるので、
 *      クライアントの検証だけでは「必須」の意味が無い。
 *   2. **メールが主、DB保存はベストエフォート**（2026-12-04 追加）。
 *      保存先（contact_inquiries）が未作成でもメールは必ず送る。保存失敗で
 *      問い合わせを落とさない（エラーはログに残す）。
 *   3. 両方のメールが失敗した時だけエラーを返す（＝問い合わせが消えたことを
 *      黙って成功にしない）。
 */

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

interface SaveResult {
  saved: boolean;
  error?: string;
}

/**
 * contact_inquiries への保存。**失敗しても例外を投げない**。
 * テーブル未作成・環境変数未設定・接続障害のいずれも「保存できなかった」として扱い、
 * 呼び出し側はメール送信へ進む（/api/consult-booking と同じ設計）。
 */
async function saveContactInquiry(
  value: ContactValue,
  meta: { userAgent: string; ip: string | null }
): Promise<SaveResult> {
  try {
    const supabase = getSupabaseAdmin();
    const base = {
      kind: value.kind,
      name: value.name,
      organization: value.organization || null,
      email: value.email,
      phone: value.phone || null,
      message: value.message,
      // メンター紹介依頼のときだけ、選択名を「、」区切りの1行にする
      mentors: value.mentors.length > 0 ? value.mentors.join('、') : null,
      user_agent: meta.userAgent.slice(0, 500),
      ip: meta.ip,
    };
    // 2026-12-07: アドバイザー応募／メンター立候補。列がまだ無いDBでも
    // 保存が止まらないよう、列エラーのときはチェック無しで1度だけ入れ直す。
    let { error } = await supabase.from('contact_inquiries').insert({
      ...base,
      wants_advisor: value.wantsAdvisor,
      wants_mentor: value.wantsMentor,
    });
    if (error && (error.code === '42703' || error.code === 'PGRST204')) {
      ({ error } = await supabase.from('contact_inquiries').insert(base));
    }

    if (error) {
      console.error('[api/contact] DB保存に失敗（メール送信は継続）:', error.message);
      return { saved: false, error: error.message };
    }
    return { saved: true };
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    console.error('[api/contact] DB保存に失敗（メール送信は継続）:', message);
    return { saved: false, error: message };
  }
}

export async function POST(request: NextRequest) {
  let body: Partial<ContactInput>;
  try {
    body = (await request.json()) as Partial<ContactInput>;
  } catch {
    return NextResponse.json(
      { ok: false, errors: ['送信内容を読み取れませんでした。画面を再読み込みしてお試しください'] },
      { status: 400 }
    );
  }

  // 1) サーバー側の必須検証（クライアントと同じ規則を共有）
  const validated = validateContact(body);
  if (!validated.ok) {
    return NextResponse.json({ ok: false, errors: validated.errors }, { status: 400 });
  }
  const value = validated.value;

  // 2) DB保存（ベストエフォート。失敗してもメール送信へ進む）
  const userAgent = request.headers.get('user-agent') || '';
  const ip =
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    request.headers.get('x-real-ip') ||
    null;
  await saveContactInquiry(value, { userAgent, ip });

  // 3) メール送信（控えメール＋社内アラート）
  const receivedAt = new Date().toLocaleString('ja-JP', { timeZone: 'Asia/Tokyo' });
  const mailInput = {
    kind: value.kind,
    name: value.name,
    organization: value.organization,
    email: value.email,
    phone: value.phone,
    message: value.message,
    // メンターの紹介依頼（/contact?topic=mentor）のときだけ入る
    ...(value.mentorMode ? { mentors: value.mentors, mentorMode: value.mentorMode } : {}),
    // 2026-12-07: 該当する方のチェック（メール本文に載せる）
    wantsAdvisor: value.wantsAdvisor,
    wantsMentor: value.wantsMentor,
  };

  const [confirmation, notification] = await Promise.all([
    sendContactConfirmationEmail(mailInput),
    sendContactAdminNotification(mailInput, receivedAt),
  ]);

  if (!confirmation.success) {
    console.error('[api/contact] 控えメール送信失敗:', confirmation.error);
  }
  if (!notification.success) {
    console.error('[api/contact] 社内アラート送信失敗:', notification.error);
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
  return NextResponse.json({ ok: true, confirmationSent: confirmation.success });
}
