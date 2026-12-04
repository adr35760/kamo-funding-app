import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase-admin';
import {
  buildMatcher,
  matchAppointment,
  type ConsultRow,
  type MatchMethod,
} from '@/lib/appointment-match';
import {
  attendeeEmails,
  eventEndIso,
  eventStartIso,
  hashDescription,
  isCalendarConfigured,
  listCalendarEvents,
  normalizeEventStatus,
  type CalendarEvent,
} from '@/lib/google-calendar';

/**
 * GET /api/cron/appointments
 *
 * Googleカレンダーの「生島個別ミーティング」の予約を DB に写し、
 * /consult の申込（consult_bookings）と突き合わせる cron。
 *
 * 2026-12-04 t iku 承認（P0-3〜P0-6）。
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
 * 突合の考え方（勝手に確定しない）:
 *   1) 参加者メールが申込メールと**完全一致**   → 一致（email_exact）
 *   2) 小文字化・空白除去・+以降除去して一致   → 一致（email_normalized）
 *   3) それでも無ければ、予定の開始時刻の±30分に**申込が作られた**人を候補に
 *      → 候補（time_window）。**自動確定はしない**（管理画面で「候補」と出る）
 *   4) どれも無ければ none
 *   🔴 同じメールの申込が複数あるときは、開始時刻に一番近い1件を候補として記録し
 *      time_window（＝人が見る）にする。勝手に「一致」にはしない。
 */

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const maxDuration = 300;

/** 何日前から取得するか */
const DAYS_BACK = 90;
/** 何日後まで取得するか */
const DAYS_AHEAD = 60;
/** 時刻による候補の許容幅（分） */
const TIME_WINDOW_MINUTES = 30;

interface AppointmentUpsertRow {
  google_event_id: string;
  summary: string | null;
  start_at: string | null;
  end_at: string | null;
  status: string;
  attendee_emails: string[];
  description_hash: string | null;
  raw_status: string | null;
  synced_at: string;
  matched_consult_id: string | null;
  match_method: MatchMethod;
  updated_at: string;
}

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

  const now = new Date();
  const timeMin = new Date(now.getTime() - DAYS_BACK * 24 * 60 * 60 * 1000).toISOString();
  const timeMax = new Date(now.getTime() + DAYS_AHEAD * 24 * 60 * 60 * 1000).toISOString();

  try {
    const supabase = getSupabaseAdmin();

    // 1) まず保存先があるか確認する（無ければカレンダーを叩かない＝無駄なAPI消費をしない）
    //    既存の突合結果も一緒に読む（毎回の上書きで「一致」が「候補」に落ちないように残す）
    const { data: existingRows, error: existingError } = await supabase
      .from('appointment_bookings')
      .select('google_event_id, matched_consult_id, match_method')
      .limit(5000);

    if (existingError) {
      if (isMissingTable(existingError)) {
        // マイグレーション未実行。ここで終わる（DBには何も書かない）
        return NextResponse.json({
          ok: true,
          needsMigration: true,
          message:
            'supabase/migration-appointments-2026-12-04.sql を実行すると、予約の保存と突合が始まります（未実行の間は何もしません）',
        });
      }
      console.error('[cron/appointments] appointment_bookings の取得に失敗:', existingError.message);
      return NextResponse.json({ ok: false, error: existingError.message }, { status: 500 });
    }

    const existing = new Map<string, { consultId: string | null; method: string | null }>();
    for (const row of existingRows ?? []) {
      existing.set(String(row.google_event_id), {
        consultId: (row.matched_consult_id as string | null) ?? null,
        method: (row.match_method as string | null) ?? null,
      });
    }

    // 2) カレンダーから取得（GETのみ・読み取り専用）
    const { events, truncated } = await listCalendarEvents({ timeMin, timeMax });

    // 3) 申込（突合の材料）。取れなければ突合はせず、予定の保存だけ行う
    const { data: consultRows, error: consultError } = await supabase
      .from('consult_bookings')
      .select('id, email, created_at')
      .order('created_at', { ascending: false })
      .limit(2000);

    if (consultError) {
      console.error('[cron/appointments] consult_bookings の取得に失敗:', consultError.message);
    }
    const consults = (consultRows ?? []) as ConsultRow[];

    // 4) 突合に使う索引
    const matcher = buildMatcher(consults);
    const claimed = new Set<string>();

    const syncedAt = now.toISOString();
    const rows: AppointmentUpsertRow[] = [];
    let cancelledCount = 0;

    for (const event of events) {
      const startAt = eventStartIso(event);
      const status = normalizeEventStatus(event.status);
      if (status === 'cancelled') cancelledCount++;

      const match = matchAppointment({
        event,
        startAt,
        matcher,
        claimed,
        prior: existing.get(event.id) ?? null,
      });
      if (match.consultId) claimed.add(match.consultId);

      rows.push({
        google_event_id: event.id,
        summary: event.summary ?? null,
        start_at: startAt,
        end_at: eventEndIso(event),
        status,
        attendee_emails: attendeeEmails(event),
        description_hash: hashDescription(event.description),
        raw_status: event.status ?? null,
        synced_at: syncedAt,
        matched_consult_id: match.consultId,
        match_method: match.method,
        updated_at: syncedAt,
      });
    }

    // 5) 保存（google_event_id で上書き）
    let upserted = 0;
    const CHUNK = 200;
    for (let i = 0; i < rows.length; i += CHUNK) {
      const chunk = rows.slice(i, i + CHUNK);
      const { error } = await supabase
        .from('appointment_bookings')
        .upsert(chunk, { onConflict: 'google_event_id' });
      if (error) {
        console.error('[cron/appointments] upsert に失敗:', error.message);
        return NextResponse.json(
          { ok: false, error: error.message, upserted, fetched: events.length },
          { status: 500 }
        );
      }
      upserted += chunk.length;
    }

    const matched = rows.filter(
      r => r.match_method === 'email_exact' || r.match_method === 'email_normalized'
    ).length;
    const candidates = rows.filter(r => r.match_method === 'time_window').length;

    return NextResponse.json({
      ok: true,
      fetched: events.length,
      upserted,
      matched,
      candidates,
      cancelled: cancelledCount,
      timeMin,
      timeMax,
      ...(truncated ? { truncated: true } : {}),
      ...(consultError ? { consultReadError: true } : {}),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error('[cron/appointments] error:', message);
    return NextResponse.json({ ok: false, error: 'cron実行中にエラーが発生しました' }, { status: 500 });
  }
}

/** appointment_bookings が未作成（マイグレーション未実行）かを判定する */
function isMissingTable(error: { code?: string; message?: string }): boolean {
  if (error.code === '42P01' || error.code === 'PGRST205') return true;
  const m = (error.message || '').toLowerCase();
  return (
    (m.includes('does not exist') && m.includes('appointment_bookings')) ||
    m.includes('could not find the table')
  );
}
