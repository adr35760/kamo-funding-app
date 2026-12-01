import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase-admin';

/**
 * GET /api/admin/consult
 *
 * 予約前アンケート（/consult）の申し込み一覧を返す（管理画面「相談（/consult）」タブ用）。
 *
 * 保護: /api/admin/* は middleware の認証（Basic認証 or Googleログイン）で守られている。
 *
 * 🔴 取得に失敗したときに空配列を返さない（「0件」と障害を取り違えない）。
 *    テーブル未作成だけは needsMigration で区別する。
 */

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

function isMissingTable(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  if (error.code === '42P01') return true;
  const m = (error.message || '').toLowerCase();
  return m.includes('does not exist') || m.includes('could not find the table');
}

export async function GET() {
  try {
    const supabase = getSupabaseAdmin();

    const { data, error } = await supabase
      .from('consult_bookings')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(1000);

    if (error) {
      if (isMissingTable(error)) {
        return NextResponse.json({
          ok: true,
          bookings: [],
          needsMigration: true,
          error:
            '保存先テーブル（consult_bookings）が未作成です。supabase/migration-consult-bookings-booked-2026-12-01.sql を Supabase の SQL Editor で実行してください。',
        });
      }
      console.error('[admin/consult] query error:', error);
      return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
    }

    return NextResponse.json({ ok: true, bookings: data ?? [] });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    console.error('[admin/consult] error:', message);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
