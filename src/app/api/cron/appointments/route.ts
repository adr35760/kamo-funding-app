import { NextRequest, NextResponse } from 'next/server';
import { isCalendarConfigured } from '@/lib/google-calendar';
import { runAppointmentSync } from '@/lib/appointment-sync';

/**
 * GET /api/cron/appointments
 *
 * Googleカレンダーの「生島個別ミーティング」の予約を DB に写し、
 * /consult の申込（consult_bookings）と突き合わせる cron。
 *
 * 2026-12-04 t iku 承認（P0-3〜P0-6）。処理の中身は src/lib/appointment-sync.ts。
 *
 * 🔴 **読み取り専用**。カレンダーへの書き込み・削除は絶対にしない。
 *
 * 🔴 **鍵が無いときは何もせず 200 で返す**（{ ok:true, skipped:'no_credentials' }）。
 *    サイトもDBも壊さない。t iku が GOOGLE_SA_JSON / GOOGLE_CALENDAR_ID を
 *    入れた瞬間から、このcronが動き出す（コード変更は不要）。
 *    ※ この「未設定」の応答は認証より前に返す。何も触らないので情報も出ないし、
 *      「鍵を入れたのに200か」を外から確認できるようにするため。
 *
 * 取得範囲: 90日前 〜 60日後（過去の予約も突合したいため）。
 *
 * 実行頻度: vercel.json で **1日1回**（10:00 JST）。
 *   🔴 このプロジェクトは毎時（`15 * * * *`）を書くとデプロイが失敗する（2026-12-04 実測）。
 *   鍵を入れた直後の確認は、管理画面の「今すぐ取得」（/api/admin/appointments/sync）を使う。
 *
 * 突合の考え方（勝手に確定しない）:
 *   1) 参加者メールが申込メールと**完全一致**   → 一致（email_exact）
 *   2) 小文字化・空白除去・+以降除去して一致   → 一致（email_normalized）
 *   3) それでも無ければ、予定の開始時刻の±30分に**申込が作られた**人を候補に
 *      → 候補（time_window）。**自動確定はしない**（管理画面で「候補」と出る）
 *   4) どれも無ければ none
 */

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const maxDuration = 300;

export async function GET(request: NextRequest) {
  const isProd = process.env.NODE_ENV === 'production';
  const cronSecret = process.env.CRON_SECRET;

  // 🔴 鍵が無いときは、認証より先に「何もしない」を返す（何も触らないため安全）
  if (!isCalendarConfigured()) {
    return NextResponse.json({
      ok: true,
      skipped: 'no_credentials',
      message:
        'GOOGLE_SA_JSON / GOOGLE_CALENDAR_ID が未設定のため、カレンダーは取得していません（サイトへの影響はありません）',
    });
  }

  if (isProd && !cronSecret) {
    return NextResponse.json(
      { ok: false, error: 'CRON_SECRET が設定されていません。Vercel環境変数に設定してください。' },
      { status: 401 }
    );
  }
  if (cronSecret) {
    const auth = request.headers.get('authorization') || '';
    if (auth !== `Bearer ${cronSecret}`) {
      return NextResponse.json({ ok: false, error: 'unauthorized' }, { status: 401 });
    }
  } else if (isProd) {
    return NextResponse.json({ ok: false, error: 'unauthorized' }, { status: 401 });
  }

  const result = await runAppointmentSync();

  if (result.needsMigration) {
    return NextResponse.json({
      ok: true,
      needsMigration: true,
      message:
        'supabase/migration-appointments-2026-12-04.sql を実行すると、予約の保存と突合が始まります（未実行の間は何もしません）',
    });
  }

  if (!result.ok) {
    return NextResponse.json(result, { status: 500 });
  }

  return NextResponse.json({
    ok: true,
    fetched: result.fetched ?? 0,
    upserted: result.upserted ?? 0,
    matched: result.matched ?? 0,
    candidates: result.candidates ?? 0,
    cancelled: result.cancelled ?? 0,
    ...(result.truncated ? { truncated: true } : {}),
    ...(result.consultReadError ? { consultReadError: true } : {}),
  });
}
