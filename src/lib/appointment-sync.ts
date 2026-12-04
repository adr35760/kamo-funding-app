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
} from '@/lib/google-calendar';

/**
 * カレンダーの予約を DB に写して申込と突き合わせる本体（2026-12-04・P0-3/P0-4）。
 *
 * 呼び出し元は2つ:
 *   - /api/cron/appointments（Vercel Cron・1日1回）
 *   - /api/admin/appointments/sync（管理画面の「今すぐ取得」・鍵を入れた直後の確認用）
 *
 * 🔴 **読み取り専用**。カレンダーへの書き込み・削除は絶対にしない。
 * 🔴 鍵が無いときは何もせず skipped:'no_credentials' を返す（サイトもDBも壊さない）。
 */

/** 何日前から取得するか */
const DAYS_BACK = 90;
/** 何日後まで取得するか */
const DAYS_AHEAD = 60;

export interface SyncResult {
  ok: boolean;
  /** 鍵が未設定 */
  skipped?: 'no_credentials';
  /** マイグレーション未実行 */
  needsMigration?: boolean;
  /** カレンダーから取れた予定数（キャンセル含む） */
  fetched?: number;
  /** DBに書いた件数 */
  upserted?: number;
  /** メールで一致した件数 */
  matched?: number;
  /** 時刻の近さで候補になった件数 */
  candidates?: number;
  /** キャンセル済みの予定数 */
  cancelled?: number;
  /** 取得件数の上限で打ち切った */
  truncated?: boolean;
  /** 申込テーブルが読めず突合できなかった */
  consultReadError?: boolean;
  error?: string;
}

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

export async function runAppointmentSync(): Promise<SyncResult> {
  if (!isCalendarConfigured()) {
    return { ok: true, skipped: 'no_credentials' };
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
        return { ok: true, needsMigration: true };
      }
      console.error('[appointment-sync] appointment_bookings の取得に失敗:', existingError.message);
      return { ok: false, error: existingError.message };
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
      console.error('[appointment-sync] consult_bookings の取得に失敗:', consultError.message);
    }
    const consults = (consultRows ?? []) as ConsultRow[];

    // 4) 突合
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
        console.error('[appointment-sync] upsert に失敗:', error.message);
        return { ok: false, error: error.message, upserted, fetched: events.length };
      }
      upserted += chunk.length;
    }

    return {
      ok: true,
      fetched: events.length,
      upserted,
      matched: rows.filter(
        r => r.match_method === 'email_exact' || r.match_method === 'email_normalized'
      ).length,
      candidates: rows.filter(r => r.match_method === 'time_window').length,
      cancelled: cancelledCount,
      ...(truncated ? { truncated: true } : {}),
      ...(consultError ? { consultReadError: true } : {}),
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error('[appointment-sync] error:', message);
    return { ok: false, error: message };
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
