import { NextResponse } from 'next/server';
import { isCalendarConfigured } from '@/lib/google-calendar';
import { runAppointmentSync } from '@/lib/appointment-sync';

/**
 * POST /api/admin/appointments/sync
 *
 * 管理画面「相談」タブの **「今すぐ取得」** 用（2026-12-04 t iku 承認・P0-6）。
 *
 * Vercel Cron は1日1回なので、鍵を入れた直後に「ちゃんと取れるか」を
 * その場で確かめられるようにするためのもの。中身は cron と同じ処理。
 *
 * 🔴 読み取り専用。カレンダーへの書き込みはしない。
 * 🔴 鍵が未設定なら { ok:true, skipped:'no_credentials' } を返す（何もしない）。
 *
 * 保護: /api/admin/* は src/middleware.ts の認証で守られている。
 */

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const maxDuration = 300;

export async function POST() {
  if (!isCalendarConfigured()) {
    return NextResponse.json({
      ok: true,
      skipped: 'no_credentials',
      message:
        'GOOGLE_SA_JSON / GOOGLE_CALENDAR_ID が未設定のため、カレンダーは取得していません',
    });
  }

  const result = await runAppointmentSync();

  if (result.needsMigration) {
    return NextResponse.json({
      ok: false,
      needsMigration: true,
      error:
        'supabase/migration-appointments-2026-12-04.sql が未実行のため、予約を保存できません',
    });
  }

  if (!result.ok) {
    return NextResponse.json(result, { status: 500 });
  }

  return NextResponse.json(result);
}
