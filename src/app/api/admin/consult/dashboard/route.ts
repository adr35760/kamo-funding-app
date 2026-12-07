import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase-admin';
import { isCalendarConfigured } from '@/lib/google-calendar';
import {
  buildConsultDashboard,
  emptyDashboard,
  dashboardWindow,
  type AppointmentRow,
  type ConsultBookingRow,
  type ConsultRequestRow,
  type InquiryRow,
} from '@/lib/consult-dashboard';

/**
 * GET /api/admin/consult/dashboard
 *
 * 管理画面「ダッシュボード」タブの集計。2026-12-06 t iku依頼。
 *
 * 設計方針:
 *   1) **集計はサーバー側で行い、返すのは集計値だけ**。
 *      氏名・メール・相談内容などの PII は select すらしない（列名で絞る）。
 *      直近の予定も「日付・時刻・件数・仮かどうか」だけで、誰の予定かは返さない。
 *   2) 🔴 取得に失敗したときに 0 件として返さない。既存 /api/admin/consult と同じく
 *      「読めなかった（available=false）」と「0件（available=true & 0）」を区別する。
 *      テーブル未作成だけは needsMigration で案内を出す。
 *   3) カレンダーの鍵が未設定でも 200 で返す（calendarConfigured=false ＋ 注記）。
 *      画面は出るが「予約はクリック記録だけ」であることが分かるようにする。
 *   4) PostgREST の1回あたり上限（1000行）を超えないよう range でページングする。
 *      上限まで読んだ場合は truncated を立て、画面に「下限である」と出す。
 *
 * 🔴 成約の記録列（contract_status / contract_type / contract_amount / contracted_at）は
 *   SQL（migration-consult-contracts-2026-12-06.sql）を実行したDBにだけ存在する。
 *   無いDBでは**列なしで読み直し**、contractsAvailable=false として画面に「SQL未実行」を出す
 *   （500 にしない・0件と混同しない）。列があるDBでは成約を実数で集計する。
 *
 * 🔴 指標の定義は src/lib/consult-dashboard.ts の先頭コメントが正。
 *
 * 保護: /api/admin/* は middleware の認証（Googleログイン or Basic認証）で守られている。
 */

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const PAGE_SIZE = 1000;
/** 1テーブルあたりの最大取得行数（これを超えたら truncated） */
const MAX_ROWS = 8000;

interface PagedResult<T> {
  rows: T[];
  error: { code?: string; message?: string } | null;
  truncated: boolean;
}

/** 列が無い（SQL未実行）かの判定。PostgREST はセレクトでも update でも同じ形で返す */
function isMissingContractColumn(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false;
  if (error.code === '42703' || error.code === 'PGRST204') return true;
  const m = (error.message || '').toLowerCase();
  return /contract_(status|type|amount)|contracted_at/.test(m) &&
    /column|does not exist|could not find|schema cache/i.test(m);
}

function isMissingTable(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false;
  if (error.code === '42P01' || error.code === 'PGRST205') return true;
  const m = (error.message || '').toLowerCase();
  return m.includes('does not exist') || m.includes('could not find the table');
}

/**
 * range でページングして全件読む。
 * `configure` は order / gte などの絞り込みを付ける（range の後に呼んでも効く）。
 */
async function fetchPaged<T>(
  table: string,
  columns: string,
  configure: (q: SupabaseQuery) => SupabaseQuery
): Promise<PagedResult<T>> {
  const supabase = getSupabaseAdmin();
  const rows: T[] = [];
  for (let offset = 0; offset < MAX_ROWS; offset += PAGE_SIZE) {
    const base = supabase.from(table).select(columns).range(offset, offset + PAGE_SIZE - 1);
    const { data, error } = await configure(base as unknown as SupabaseQuery);
    if (error) {
      return { rows, error: error as { code?: string; message?: string }, truncated: false };
    }
    const page = (data ?? []) as T[];
    rows.push(...page);
    if (page.length < PAGE_SIZE) return { rows, error: null, truncated: false };
  }
  return { rows, error: null, truncated: true };
}

/** supabase-js のクエリビルダー（型を緩く扱うための最小限の形） */
type SupabaseQuery = {
  order: (column: string, options?: { ascending?: boolean }) => SupabaseQuery;
  gte: (column: string, value: string) => SupabaseQuery;
  lt: (column: string, value: string) => SupabaseQuery;
  not: (column: string, operator: string, value: string | null) => SupabaseQuery;
  neq: (column: string, value: string) => SupabaseQuery;
  limit: (count: number) => SupabaseQuery;
  // 実際の戻り値は PromiseLike。await できることだけ保証する
  then: Promise<{ data: unknown; error: unknown }>['then'];
};

/** 「予約」とみなす予定か（空き枠・個人の予定を除く） */
function isBookingEvent(row: AppointmentRow): boolean {
  const summary = row.summary ?? '';
  if (summary.includes('特別枠')) return false;
  const owner = (process.env.GOOGLE_CALENDAR_ID || '').trim().toLowerCase();
  const emails = (row.attendee_emails ?? [])
    .map((e) => (e ?? '').trim().toLowerCase())
    .filter((e) => e.includes('@'));
  return emails.some((e) => e !== owner);
}

export async function GET() {
  try {
    const now = new Date();
    const win = dashboardWindow(now);

    /* 1) 申込（PII は取らない列だけ） */
    const BASE_COLUMNS =
      'id, created_at, booked_at, source, status, amount, age, gender, appointment_status, implemented_at';
    const CONTRACT_COLUMNS = ', contract_status, contract_type, contract_amount, contracted_at';
    const windowQuery = (q: SupabaseQuery) =>
      q.gte('created_at', win.windowStart).lt('created_at', win.curEnd).order('created_at', { ascending: false });

    let bookings = await fetchPaged<ConsultBookingRow>(
      'consult_bookings',
      BASE_COLUMNS + CONTRACT_COLUMNS,
      windowQuery
    );
    let contractsAvailable = true;
    if (bookings.error && isMissingContractColumn(bookings.error)) {
      // 成約の列が無いDB（SQL未実行）。列を外して読み直す
      contractsAvailable = false;
      bookings = await fetchPaged<ConsultBookingRow>('consult_bookings', BASE_COLUMNS, windowQuery);
    }

    if (bookings.error) {
      if (isMissingTable(bookings.error)) {
        const base = emptyDashboard(now);
        return NextResponse.json({
          ...base,
          available: false,
          needsMigration: true,
          notices: [
            '保存先テーブル（consult_bookings）が未作成です。supabase/migration-consult-bookings-booked-2026-12-01.sql を Supabase の SQL Editor で実行してください。',
          ],
        });
      }
      console.error('[admin/consult/dashboard] consult_bookings:', bookings.error.message);
      return NextResponse.json(
        { ok: false, available: false, error: bookings.error.message ?? '申込を集計できませんでした' },
        { status: 500 }
      );
    }

    /* 2) カレンダーの実予約（突合済み）。取れなくても画面は出す */
    const appointments = await fetchPaged<AppointmentRow>(
      'appointment_bookings',
      'matched_consult_id, start_at, status',
      (q) => q.not('matched_consult_id', 'is', null).order('start_at', { ascending: false })
    );

    const appointmentsAvailable = !appointments.error;
    if (appointments.error && !isMissingTable(appointments.error)) {
      console.error('[admin/consult/dashboard] appointment_bookings:', appointments.error.message);
    }

    /* 3) 今後7日の「予約」（鍵が未設定ならスキップ。時刻と件数だけ使う）
       🔴 2026-12-08: カレンダー全体を同期するため、そのままでは予約ページの
          「個別ミーティング特別枠（空き枠）」や個人の予定まで“予約”として並ぶ。
          予約＝「自分以外の参加者がいる予定」だけに絞る（空き枠・移動などは除外）。 */
    let upcoming: AppointmentRow[] = [];
    if (appointmentsAvailable) {
      const until = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000).toISOString();
      const res = await fetchPaged<AppointmentRow>(
        'appointment_bookings',
        'matched_consult_id, start_at, status, summary, attendee_emails',
        (q) =>
          q
            .gte('start_at', now.toISOString())
            .lt('start_at', until)
            .neq('status', 'cancelled')
            .order('start_at', { ascending: true })
      );
      if (!res.error) upcoming = res.rows.filter(isBookingEvent);
    }

    /* 4) お問い合わせ（/contact）。テーブルが無ければ null（0件と区別） */
    let inquiries: InquiryRow[] | null = null;
    const inquiryRes = await fetchPaged<InquiryRow>(
      'contact_inquiries',
      'kind, created_at',
      (q) => q.gte('created_at', win.curStart).lt('created_at', win.curEnd)
    );
    if (!inquiryRes.error) inquiries = inquiryRes.rows;

    /* 5) トップ・LPの診断フォーム（参考値。ファネルには入れない）
       🔴 2026-12-07〜 トップ／LPの申込も consult_bookings に保存するので、
          同じメールが consult_bookings にある行は「参考」から除く（同じ人を2箇所に数えない）。
          突合にだけメールを使い、集計モジュールにもレスポンスにも渡さない（PIIを出さない）。 */
    let consultationRequests: ConsultRequestRow[] | null = null;
    const reqRes = await fetchPaged<ConsultRequestRow & { email?: string | null }>(
      'consult_requests',
      'email, source, created_at',
      (q) => q.gte('created_at', win.curStart).lt('created_at', win.curEnd)
    );
    if (!reqRes.error) {
      // consult_bookings 側のメール（同じ月）。読めなければ重複除去はせず全部を参考に出す
      const bookedEmails = new Set<string>();
      const emailRes = await fetchPaged<{ email: string | null }>(
        'consult_bookings',
        'email',
        (q) => q.gte('created_at', win.curStart).lt('created_at', win.curEnd)
      );
      if (!emailRes.error) {
        for (const row of emailRes.rows) {
          const key = (row.email ?? '').trim().toLowerCase();
          if (key) bookedEmails.add(key);
        }
      }
      consultationRequests = reqRes.rows
        .filter((row) => {
          const key = (row.email ?? '').trim().toLowerCase();
          return !key || !bookedEmails.has(key);
        })
        .map((row) => ({ source: row.source, created_at: row.created_at }));
    }

    const data = buildConsultDashboard({
      bookings: bookings.rows,
      appointments: appointments.rows,
      upcoming,
      inquiries,
      consultationRequests,
      now,
      calendarConfigured: isCalendarConfigured(),
      appointmentsAvailable,
      contractsAvailable,
      truncated: bookings.truncated,
    });

    return NextResponse.json(data, {
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    console.error('[admin/consult/dashboard] error:', message);
    return NextResponse.json(
      { ok: false, available: false, error: '集計できませんでした（サーバーエラー）' },
      { status: 500 }
    );
  }
}
