import type { SupabaseClient } from '@supabase/supabase-js';
import { getSupabaseAdmin } from '@/lib/supabase-admin';
import type { ConsultHistoryItem } from '@/lib/consult-history';

/**
 * 相談の変更履歴（consult_booking_events）の読み書き。
 *
 * 🔴 記録の失敗で**本体の処理を止めない**。メール送信・予約状態の更新・成約の保存は
 *    「履歴が残ったか」とは無関係に成立させる（email-log.ts と同じ方針）。
 * 🔴 テーブル未作成（SQL未実行）のときは黙って false を返す。
 *    画面は「履歴はまだありません」と出し、機能は止めない。
 *
 * 履歴は「事実」と「変更」の両方を残す:
 *   事実 … 申込・カレンダー予約・実施・成約（管理画面の外＝cron/site で決まったものも含む）
 *   変更 … 管理画面で手を動かしたもの（予約状態・成約・参加・メモ・メール送信）
 * 画面にはこの2つを1本の時系列で出す。
 */

const TABLE = 'consult_booking_events';

/** テーブル未作成・列欠落のエラーか */
function isMissing(err: { code?: string; message?: string } | null): boolean {
  if (!err) return false;
  if (err.code === '42P01' || err.code === 'PGRST205' || err.code === '42703' || err.code === 'PGRST204') {
    return true;
  }
  const m = (err.message || '').toLowerCase();
  return (
    m.includes('does not exist') ||
    m.includes('could not find the table') ||
    m.includes('could not find the') ||
    /consult_booking_events/.test(m)
  );
}

export interface AppendHistoryParams {
  bookingId: string;
  kind: string;
  title: string;
  detail?: string | null;
  fromValue?: string | null;
  toValue?: string | null;
  actor?: string | null;
  occurredAt?: string;
}

/**
 * 履歴を1行足す。成功したら true。失敗しても例外は投げない。
 */
export async function appendConsultHistory(
  params: AppendHistoryParams,
  client?: SupabaseClient
): Promise<boolean> {
  try {
    const supabase = client ?? getSupabaseAdmin();
    const { error } = await supabase.from(TABLE).insert({
      booking_id: params.bookingId,
      kind: params.kind,
      title: params.title,
      detail: params.detail ?? null,
      from_value: params.fromValue ?? null,
      to_value: params.toValue ?? null,
      actor: params.actor ?? '管理画面',
      occurred_at: params.occurredAt ?? new Date().toISOString(),
    });
    if (error) {
      if (isMissing(error)) {
        console.warn('consult_booking_events が無いため履歴をスキップしました（機能は継続）');
      } else {
        console.error('consult_booking_events insert failed:', error.message);
      }
      return false;
    }
    return true;
  } catch (e) {
    console.error('consult_booking_events 記録中の例外:', e);
    return false;
  }
}

/**
 * 1件分の履歴を古い順で返す。
 * テーブルが無い／読めないときは available=false（0件と障害を区別する）。
 */
export async function listConsultHistory(
  bookingId: string,
  client?: SupabaseClient
): Promise<{ available: boolean; items: ConsultHistoryItem[]; error?: string }> {
  try {
    const supabase = client ?? getSupabaseAdmin();
    const { data, error } = await supabase
      .from(TABLE)
      .select('id, booking_id, kind, title, detail, from_value, to_value, actor, occurred_at')
      .eq('booking_id', bookingId)
      .order('occurred_at', { ascending: true })
      .limit(300);

    if (error) {
      if (isMissing(error)) return { available: false, items: [] };
      console.error('consult_booking_events select failed:', error.message);
      return { available: false, items: [], error: error.message };
    }
    return { available: true, items: (data ?? []) as ConsultHistoryItem[] };
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    console.error('consult_booking_events 読み取り中の例外:', message);
    return { available: false, items: [], error: message };
  }
}
