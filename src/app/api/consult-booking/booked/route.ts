import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase-admin';

/**
 * POST /api/consult-booking/booked
 *
 * 予約前アンケート（/consult）の完了画面で「予約しました」を押したときに呼ぶ。
 * そのアンケート行の booked_at を立てる（＝日程まで入った人を管理画面で見分ける）。
 *
 * 設計方針:
 *  - 認証なし（申込者本人のブラウザから呼ぶため）。推測できない id（uuid）だけを受け付ける
 *  - すでに booked_at が入っている行は上書きしない（最初の予約時刻を残す）
 *  - 失敗しても画面は止めない（呼び出し側は記録できなくても「ありがとう」を出す）
 */

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(request: NextRequest) {
  let body: { id?: unknown };
  try {
    body = (await request.json()) as { id?: unknown };
  } catch {
    return NextResponse.json({ ok: false, error: 'invalid body' }, { status: 400 });
  }

  const id = typeof body.id === 'string' ? body.id.trim() : '';
  if (!UUID_RE.test(id)) {
    return NextResponse.json({ ok: false, error: 'invalid id' }, { status: 400 });
  }

  try {
    const supabase = getSupabaseAdmin();
    const { error } = await supabase
      .from('consult_bookings')
      .update({ booked_at: new Date().toISOString() })
      .eq('id', id)
      .is('booked_at', null);

    if (error) {
      // 列が無い（マイグレーション未実行）／テーブルが無い場合もここに来る
      console.error('[api/consult-booking/booked] 更新に失敗:', error.message);
      return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
    }
    return NextResponse.json({ ok: true });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    console.error('[api/consult-booking/booked] 更新に失敗:', message);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
