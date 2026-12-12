import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase-admin';
import { isCalendarConfigured } from '@/lib/google-calendar';
import { isSheetsConfigured } from '@/lib/google-sheets';
import { getLastSheetSyncRun } from '@/lib/consult-sheet-sync';

/**
 * GET /api/admin/consult
 *
 * 予約前アンケート（/consult）の申し込み一覧を返す（管理画面「相談（/consult）」タブ用）。
 *
 * 保護: /api/admin/* は middleware の認証（Basic認証 or Googleログイン）で守られている。
 *
 * 🔴 取得に失敗したときに空配列を返さない（「0件」と障害を取り違えない）。
 *    テーブル未作成だけは needsMigration で区別する。
 *
 * 2026-12-04 追加（P0-4）:
 *   カレンダーの実予約（appointment_bookings）を突合結果ごとに添えて返す。
 *   - booked_at          … 完了画面の「予約しました」を押した記録（クリックの記録）
 *   - appointment_start_at … カレンダー上の実際の予約日時（**こちらが正**）
 *   の2つを混ぜずに返し、画面側で別の列として出す。
 *
 *   🔴 カレンダーの鍵が未設定でもこのAPIは200で返す（calendarConfigured=false）。
 *      「未接続」は画面の注意表示に使うだけで、申込一覧の表示は止めない。
 *
 * 2026-12-07 追加（参加区分・連絡メモ）:
 *   event_tags / contact_note / last_contacted_at も同じSQLで足す。
 *   列が無いDBでは tagsAvailable=false を返し、画面は参加ボタンとメール送信を無効化する。
 *
 * 2026-12-06 追加（成約の記録）:
 *   成約の列（contract_status など）は SQL を実行したDBにだけある。
 *   `select('*')` は列が無くても失敗しないので、別に1件だけ覗いて
 *   contractAvailable（false＝SQL未実行）を返す。画面はこれで入力欄を無効化する。
 */

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

interface AppointmentInfo {
  start_at: string | null;
  end_at: string | null;
  state: string | null;
  match_method: string | null;
}

/** 成約の記録列が無い（SQL未実行）かの判定 */
function isMissingContractColumn(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  if (error.code === '42703' || error.code === 'PGRST204') return true;
  const m = (error.message || '').toLowerCase();
  return /contract_(status|type|amount)|contracted_at/.test(m) &&
    /column|does not exist|could not find|schema cache/i.test(m);
}

function isMissingTable(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  if (error.code === '42P01' || error.code === 'PGRST205') return true;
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
          calendarConfigured: isCalendarConfigured(),
          appointmentsAvailable: false,
          contractAvailable: false,
          tagsAvailable: false,
          mailLogAvailable: false,
          mailSends: {},
          historyAvailable: false,
          sheetConfigured: isSheetsConfigured(),
          sheetSync: null,
          rankAvailable: false,
          error:
            '保存先テーブル（consult_bookings）が未作成です。supabase/migration-consult-bookings-booked-2026-12-01.sql を Supabase の SQL Editor で実行してください。',
        });
      }
      console.error('[admin/consult] query error:', error);
      return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
    }

    // カレンダーの実予約（突合済みのものだけ）。テーブルが無ければ空で続行する
    const appointments = new Map<string, AppointmentInfo>();
    let appointmentsAvailable = true;
    let appointmentsError: string | null = null;

    const { data: apptRows, error: apptError } = await supabase
      .from('appointment_bookings')
      .select('matched_consult_id, start_at, end_at, status, match_method')
      .not('matched_consult_id', 'is', null)
      .order('start_at', { ascending: false })
      .limit(2000);

    if (apptError) {
      appointmentsAvailable = false;
      appointmentsError = isMissingTable(apptError)
        ? 'カレンダーの保存先（appointment_bookings）が未作成です。supabase/migration-appointments-2026-12-04.sql を実行してください。'
        : apptError.message;
      if (!isMissingTable(apptError)) {
        console.error('[admin/consult] appointment_bookings query error:', apptError.message);
      }
    } else {
      for (const row of apptRows ?? []) {
        const consultId = String(row.matched_consult_id ?? '');
        if (!consultId) continue;
        const next: AppointmentInfo = {
          start_at: (row.start_at as string | null) ?? null,
          end_at: (row.end_at as string | null) ?? null,
          state: (row.status as string | null) ?? null,
          match_method: (row.match_method as string | null) ?? null,
        };
        const prev = appointments.get(consultId);
        // 同じ申込に複数の予定が当たっている場合は「メール一致」を優先して見せる
        if (!prev || rankMatch(next.match_method) > rankMatch(prev.match_method)) {
          appointments.set(consultId, next);
        }
      }
    }

    // 成約の記録列があるか（SQL未実行なら false）。1件だけ覗く（データは使わない）
    let contractAvailable = true;
    const contractProbe = await supabase
      .from('consult_bookings')
      .select('contract_status')
      .limit(1);
    if (contractProbe.error) {
      contractAvailable = false;
      if (!isMissingContractColumn(contractProbe.error) && !isMissingTable(contractProbe.error)) {
        console.error('[admin/consult] contract probe error:', contractProbe.error.message);
      }
    }

    // 参加区分・連絡メモの列があるか（2026-12-07 追加分・SQL未実行なら false）
    let tagsAvailable = true;
    const tagsProbe = await supabase
      .from('consult_bookings')
      .select('event_tags')
      .limit(1);
    if (tagsProbe.error) {
      tagsAvailable = false;
      const m = tagsProbe.error.message || '';
      const missing = tagsProbe.error.code === '42703' || tagsProbe.error.code === 'PGRST204' || /event_tags/i.test(m);
      if (!missing && !isMissingTable(tagsProbe.error)) {
        console.error('[admin/consult] tags probe error:', m);
      }
    }

    // 送信ログ（email_logs）から「種別ごとの前回送信日時」を集める（2026-12-07 追加）。
    // 🔴 二重送信を防ぐために画面へ返すだけ。ここでは送信しない。
    //    列が無いDB（SQL未実行）では mailLogAvailable=false で続行する。
    const mailSends: Record<string, Record<string, string>> = {};
    let mailLogAvailable = true;
    const bookingIds = (data ?? []).map((row: Record<string, unknown>) => String(row.id));
    if (bookingIds.length > 0) {
      try {
        // URL長を抑えるため300件ずつ読む（一覧は最大1000件）
        for (let i = 0; i < bookingIds.length; i += 300) {
          const chunk = bookingIds.slice(i, i + 300);
          const { data: logRows, error: logError } = await supabase
            .from('email_logs')
            .select('consult_booking_id, template_type, sent_at, status')
            .in('consult_booking_id', chunk)
            .order('sent_at', { ascending: false })
            .limit(3000);
          if (logError) {
            mailLogAvailable = false;
            console.warn('[admin/consult] email_logs を読めません（前回送信日時は出ません）:', logError.message);
            break;
          }
          for (const row of logRows ?? []) {
            const bookingId = String(row.consult_booking_id ?? '');
            const type = String(row.template_type ?? '');
            const sentAt = row.sent_at ? String(row.sent_at) : '';
            if (!bookingId || !type || !sentAt) continue;
            if (String(row.status ?? '') === 'failed') continue;
            const perBooking = mailSends[bookingId] ?? (mailSends[bookingId] = {});
            const key = type.startsWith('consult_') ? type.slice('consult_'.length) : type;
            // 新しい順に来るので、最初に入った値が最新
            if (!perBooking[key]) perBooking[key] = sentAt;
          }
        }
      } catch (e) {
        mailLogAvailable = false;
        console.warn('[admin/consult] email_logs の集計に失敗:', e);
      }
    }

    // 変更履歴の保存先（consult_booking_events）があるか（SQL未実行なら false）
    let historyAvailable = true;
    const historyProbe = await supabase.from('consult_booking_events').select('id').limit(1);
    if (historyProbe.error) {
      historyAvailable = false;
      console.warn('[admin/consult] consult_booking_events を読めません（履歴は無効）:', historyProbe.error.message);
    }

    // スプレッドシート同期（2026-12-12）の状態。
    //   sheetConfigured … 鍵（GOOGLE_SA_JSON）があるか＝「今すぐ同期」を出すか
    //   sheetSync       … 最後にいつ・どんな結果だったか（無ければ null）
    //   rankAvailable   … ランク列がDBにあるか（SQL未実行なら false）
    let rankAvailable = true;
    const rankProbe = await supabase.from('consult_bookings').select('rank').limit(1);
    if (rankProbe.error) {
      rankAvailable = false;
      const m = rankProbe.error.message || '';
      if (!/rank/i.test(m) && !isMissingTable(rankProbe.error)) {
        console.error('[admin/consult] rank probe error:', m);
      }
    }

    const sheetConfigured = isSheetsConfigured();
    const sheetSync = await getLastSheetSyncRun(supabase);

    const bookings = (data ?? []).map((row: Record<string, unknown>) => {
      const appt = appointments.get(String(row.id)) ?? null;
      return {
        ...row,
        appointment_start_at: appt?.start_at ?? null,
        appointment_end_at: appt?.end_at ?? null,
        appointment_state: appt?.state ?? null,
        match_method: appt?.match_method ?? null,
      };
    });

    return NextResponse.json({
      ok: true,
      bookings,
      calendarConfigured: isCalendarConfigured(),
      appointmentsAvailable,
      appointmentsError,
      contractAvailable,
      tagsAvailable,
      mailLogAvailable,
      mailSends,
      historyAvailable,
      sheetConfigured,
      sheetSync,
      rankAvailable,
    });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    console.error('[admin/consult] error:', message);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}

/** メール一致 > 時刻の候補 > なし の順に強い */
function rankMatch(method: string | null): number {
  if (method === 'email_exact') return 3;
  if (method === 'email_normalized') return 2;
  if (method === 'time_window') return 1;
  return 0;
}
