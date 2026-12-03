import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase-admin';
import {
  sendConsultBookingConfirmationEmail,
  sendConsultBookingAdminNotification,
} from '@/lib/email';
import { validateConsultBooking, type ConsultBookingInput, type ConsultBookingValue } from '@/lib/consult-booking-shared';

/**
 * POST /api/consult-booking
 *
 * 個別相談の予約前アンケート（/consult）の送信先。
 * 2026-11-24 t iku指示: アンケートを入力しないと予約スケジュールへ進めない作り。
 * 2026-12-04 t iku指示: 必須は「お名前・メールアドレス・カテゴリー」の3つだけ。
 *   年齢・性別・企画・希望金額・その他は任意（未入力のまま保存できる）。
 *
 * 🔴 既存の /api/consult（トップページの質問窓口）とは**別の入り口**として分ける。
 *    - 予約前アンケートは項目が違う（カテゴリー・希望金額を含む）
 *    - 送信後の案内が違う（予約カレンダーのリンクを返す）
 *
 * 設計方針は既存APIと揃える:
 *   1. 必須検証はサーバー側でも行う（ブラウザの required は外せる）
 *   2. DB保存は任意（consult_bookings 未作成でもメールは必ず送る）
 *   3. 送信は「申込者へのサンキュー（予約カレンダー付き）」＋「社内アラート」の2通。
 *      両方失敗した時だけエラーを返す。
 */

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

interface SaveResult {
  saved: boolean;
  /** 保存できた行のid（完了画面から「予約しました」を記録するのに使う） */
  id?: string;
  error?: string;
}

/** consult_bookings への保存。**失敗しても例外を投げない**（リードを落とさない） */
async function saveConsultBooking(
  value: ConsultBookingValue,
  meta: { userAgent: string; ip: string | null }
): Promise<SaveResult> {
  try {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('consult_bookings')
      .insert({
        name: value.name,
        // 🔴 年齢・性別は任意。未入力は null を入れる
        //    （consult_bookings 側の NOT NULL は migration-consult-form-optional-2026-12-04.sql で外す）
        gender: value.gender,
        status: value.status,
        age: value.age,
        email: value.email,
        category: value.category,
        idea: value.idea,
        amount: value.amount,
        other: value.other,
        source: value.source,
        user_agent: meta.userAgent.slice(0, 500),
        ip: meta.ip,
      })
      .select('id')
      .single();

    if (error) {
      console.error('[api/consult-booking] DB保存に失敗（メール送信は継続）:', error.message);
      return { saved: false, error: error.message };
    }
    return { saved: true, id: (data as { id?: string } | null)?.id };
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    console.error('[api/consult-booking] DB保存に失敗（メール送信は継続）:', message);
    return { saved: false, error: message };
  }
}

export async function POST(request: NextRequest) {
  let body: Partial<ConsultBookingInput>;
  try {
    body = (await request.json()) as Partial<ConsultBookingInput>;
  } catch {
    return NextResponse.json(
      { ok: false, errors: ['送信内容を読み取れませんでした。画面を再読み込みしてお試しください'] },
      { status: 400 }
    );
  }

  const validated = validateConsultBooking(body);
  if (!validated.ok) {
    return NextResponse.json({ ok: false, errors: validated.errors }, { status: 400 });
  }
  const value = validated.value;

  const userAgent = request.headers.get('user-agent') || '';
  const ip =
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    request.headers.get('x-real-ip') ||
    null;
  const save = await saveConsultBooking(value, { userAgent, ip });

  const receivedAt = new Date().toLocaleString('ja-JP', { timeZone: 'Asia/Tokyo' });

  const mailInput = {
    name: value.name,
    gender: value.gender ?? '',
    status: value.status,
    age: value.age,
    email: value.email,
    category: value.category,
    idea: value.idea,
    amount: value.amount,
    other: value.other,
    source: value.source,
  };
  const [confirmation, notification] = await Promise.all([
    sendConsultBookingConfirmationEmail(mailInput),
    sendConsultBookingAdminNotification(mailInput, receivedAt),
  ]);

  if (!confirmation.success) {
    console.error('[api/consult-booking] サンキュー送信失敗:', confirmation.error);
  }
  if (!notification.success) {
    console.error('[api/consult-booking] 社内アラート送信失敗:', notification.error);
  }

  // 保存・サンキュー・アラートの3つすべて失敗した時だけエラー（黙って成功にしない）
  const delivered = save.saved || confirmation.success || notification.success;
  if (!delivered) {
    return NextResponse.json(
      { ok: false, errors: ['送信に失敗しました。時間をおいてもう一度お試しください'] },
      { status: 500 }
    );
  }

  // idは完了画面の「予約しました」記録に使う（保存できなかった場合は無し）
  return NextResponse.json({ ok: true, id: save.id ?? null });
}
