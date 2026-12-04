'use client';

import { useEffect, useMemo, useState } from 'react';

/**
 * 管理画面「相談（/consult）」タブ。
 *
 * 予約前アンケート（/consult）の申し込みを一覧する。2026-12-01 t iku依頼。
 *
 * 2026-12-04 改修（t iku 承認・P0-4/P0-5）:
 *   1) Googleカレンダーの**実際の予約**を一覧に出す（予約日時・突合）
 *   2) 「予約」を**2つの別の指標**に分ける
 *        - 「予約しました」クリック … 完了画面でボタンを押した記録（自己申告に近い）
 *        - カレンダーの実予約     … Googleカレンダーに予約が入っている事実（**こちらが正**）
 *   3) 予約状態（予約済／実施／キャンセル／変更）を手で更新できるようにする
 *   4) カレンダー未接続のときは上部に「設定待ち」を出す
 *
 * 🔴 GA4 の booking_click / booking_confirmed は**補助指標**。
 *    実予約の正はこの画面に出るカレンダーのデータ（DB）。
 *
 * 🔴 取得に失敗したときに「0件」と書かない（障害と0件を取り違えると対応を誤る）。
 *    テーブル未作成（needsMigration）は、実行するSQLを画面に出す。
 */

interface ConsultBooking {
  id: string;
  created_at: string;
  name: string;
  /** 2026-12-04〜任意（未入力は null） */
  gender: string | null;
  status: string;
  /** 2026-12-04〜任意（未入力は null） */
  age: number | null;
  email: string;
  /** 挑戦したいことのカテゴリー（2026-12-04〜必須） */
  category: string | null;
  idea: string | null;
  amount: string | null;
  /** その他の相談事項（2026-12-04〜任意） */
  other: string | null;
  source: string | null;
  /** 完了画面で「予約しました」を押した記録（クリックの記録） */
  booked_at: string | null;
  /** 手動で更新する予約の状態（予約済／実施／キャンセル／変更） */
  appointment_status?: string | null;
  /** 実施した日時 */
  implemented_at?: string | null;
  /** カレンダー上の実際の予約日時（**正**） */
  appointment_start_at?: string | null;
  appointment_end_at?: string | null;
  /** confirmed / cancelled / tentative */
  appointment_state?: string | null;
  /** email_exact / email_normalized / time_window / none */
  match_method?: string | null;
}

type FilterKey = 'all' | 'confirmed' | 'clicked' | 'unbooked' | 'candidate';

const APPOINTMENT_STATUSES = ['予約済', '実施', 'キャンセル', '変更'] as const;

const thStyle: React.CSSProperties = {
  padding: '10px 12px',
  fontSize: 12,
  color: '#666',
  textAlign: 'left',
  whiteSpace: 'nowrap',
  borderBottom: '1px solid #e5e5e5',
};
const tdStyle: React.CSSProperties = {
  padding: '10px 12px',
  fontSize: 13,
  verticalAlign: 'top',
  borderBottom: '1px solid #f0f0f0',
};

function formatJst(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('ja-JP', {
    timeZone: 'Asia/Tokyo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/** 突合の表示（一致／候補／なし） */
function matchLabel(method: string | null | undefined): { text: string; color: string } {
  if (method === 'email_exact' || method === 'email_normalized') {
    return { text: '一致', color: '#2E7D32' };
  }
  if (method === 'time_window') return { text: '候補', color: '#B26A00' };
  return { text: 'なし', color: '#999' };
}

/** カレンダー上の予定の状態 */
function stateLabel(state: string | null | undefined): { text: string; color: string } {
  if (state === 'cancelled') return { text: 'キャンセル', color: '#B71C1C' };
  if (state === 'tentative') return { text: '仮', color: '#B26A00' };
  if (state === 'confirmed') return { text: '確定', color: '#2E7D32' };
  return { text: '—', color: '#999' };
}

/** 実予約があるか（キャンセルは除く） */
function hasLiveAppointment(b: ConsultBooking): boolean {
  return Boolean(b.appointment_start_at) && b.appointment_state !== 'cancelled';
}

export default function ConsultBookingsPanel() {
  const [bookings, setBookings] = useState<ConsultBooking[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [needsMigration, setNeedsMigration] = useState(false);
  const [calendarConfigured, setCalendarConfigured] = useState(true);
  const [appointmentsAvailable, setAppointmentsAvailable] = useState(true);
  const [appointmentsError, setAppointmentsError] = useState<string | null>(null);
  const [filter, setFilter] = useState<FilterKey>('all');
  /** 更新中の申込ID（二重送信よけ） */
  const [savingId, setSavingId] = useState<string | null>(null);
  /** 行ごとの更新エラー */
  const [rowErrors, setRowErrors] = useState<Record<string, string>>({});
  /** 「今すぐ取得」の実行中 */
  const [syncing, setSyncing] = useState(false);
  /** 「今すぐ取得」の結果メッセージ */
  const [syncMessage, setSyncMessage] = useState('');
  const [syncError, setSyncError] = useState('');

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/admin/consult');
      const json = (await res.json()) as {
        ok?: boolean;
        bookings?: ConsultBooking[];
        needsMigration?: boolean;
        calendarConfigured?: boolean;
        appointmentsAvailable?: boolean;
        appointmentsError?: string | null;
        error?: string;
      };
      if (!res.ok || !json.ok) {
        setBookings(null);
        setError(json.error || '相談の申し込みを取得できませんでした');
      } else {
        setBookings(json.bookings ?? []);
        setNeedsMigration(Boolean(json.needsMigration));
        setCalendarConfigured(json.calendarConfigured !== false);
        setAppointmentsAvailable(json.appointmentsAvailable !== false);
        setAppointmentsError(json.appointmentsError ?? null);
      }
    } catch {
      setBookings(null);
      setError('相談の申し込みを取得できませんでした（通信エラー）');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** 予約状態の更新（appointment_status と implemented_at だけ） */
  const updateStatus = async (id: string, next: string) => {
    setSavingId(id);
    setRowErrors(prev => {
      const copy = { ...prev };
      delete copy[id];
      return copy;
    });
    try {
      const res = await fetch(`/api/admin/consult-bookings/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ appointment_status: next || null }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        booking?: { appointment_status?: string | null; implemented_at?: string | null };
        error?: string;
      };
      if (!res.ok || !json.ok) {
        setRowErrors(prev => ({
          ...prev,
          [id]: json.error || '予約状態を更新できませんでした',
        }));
        return;
      }
      // 画面の行だけ差し替える（全件を取り直すとスクロール位置が飛ぶため）
      setBookings(prev =>
        (prev ?? []).map(b =>
          b.id === id
            ? {
                ...b,
                appointment_status: json.booking?.appointment_status ?? (next || null),
                implemented_at: json.booking?.implemented_at ?? b.implemented_at ?? null,
              }
            : b
        )
      );
    } catch {
      setRowErrors(prev => ({ ...prev, [id]: '予約状態を更新できませんでした（通信エラー）' }));
    } finally {
      setSavingId(null);
    }
  };

  /**
   * 「今すぐ取得」。Vercel Cron は1日1回なので、鍵を入れた直後の確認に使う。
   * カレンダーからの読み取りだけで、書き込みはしない。
   */
  const runSync = async () => {
    setSyncing(true);
    setSyncMessage('');
    setSyncError('');
    try {
      const res = await fetch('/api/admin/appointments/sync', { method: 'POST' });
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        skipped?: string;
        fetched?: number;
        matched?: number;
        candidates?: number;
        needsMigration?: boolean;
        error?: string;
        message?: string;
      };
      if (json.skipped === 'no_credentials') {
        setSyncError('カレンダーが未接続のため取得できません（設定待ち）');
      } else if (!res.ok || !json.ok) {
        setSyncError(json.error || 'カレンダーから取得できませんでした');
      } else {
        setSyncMessage(
          `カレンダーから${json.fetched ?? 0}件を取得し、${json.matched ?? 0}件が申込と一致、` +
            `${json.candidates ?? 0}件が候補でした。`
        );
        await load();
      }
    } catch {
      setSyncError('カレンダーから取得できませんでした（通信エラー）');
    } finally {
      setSyncing(false);
    }
  };

  const rows = useMemo(() => bookings ?? [], [bookings]);

  const counts = useMemo(() => {
    const confirmed = rows.filter(hasLiveAppointment).length;
    const clicked = rows.filter(b => b.booked_at).length;
    const unbooked = rows.filter(b => !b.booked_at && !hasLiveAppointment(b)).length;
    const candidate = rows.filter(b => b.match_method === 'time_window').length;
    return { confirmed, clicked, unbooked, candidate };
  }, [rows]);

  const shown = useMemo(() => {
    if (filter === 'confirmed') return rows.filter(hasLiveAppointment);
    if (filter === 'clicked') return rows.filter(b => b.booked_at);
    if (filter === 'unbooked') return rows.filter(b => !b.booked_at && !hasLiveAppointment(b));
    if (filter === 'candidate') return rows.filter(b => b.match_method === 'time_window');
    return rows;
  }, [rows, filter]);

  return (
    <div>
      <div
        style={{
          marginBottom: 16,
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 8,
          flexWrap: 'wrap',
        }}
      >
        <div>
          <h2 style={{ fontSize: 18, fontWeight: 700, marginBottom: 4 }}>
            相談（/consult）の申し込み
          </h2>
          <p style={{ fontSize: 13, color: '#666' }}>
            予約前アンケートの送信内容です。<strong>カレンダーの実予約</strong>と
            <strong>「予約しました」のクリック</strong>は別の列・別の件数で出しています。
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <select
            value={filter}
            onChange={e => setFilter(e.target.value as FilterKey)}
            style={{
              padding: '8px 10px',
              borderRadius: 6,
              border: '1px solid #ddd',
              background: '#fff',
              fontSize: 13,
            }}
          >
            <option value="all">すべて表示</option>
            <option value="confirmed">予約確定だけ（カレンダー）</option>
            <option value="candidate">突合の候補あり</option>
            <option value="clicked">「予約しました」を押した人</option>
            <option value="unbooked">未予約だけ（クリックも実予約もなし）</option>
          </select>
          {calendarConfigured && (
            <button
              onClick={runSync}
              disabled={syncing || loading}
              style={{
                padding: '8px 16px',
                borderRadius: 6,
                border: '1px solid #1A73E8',
                background: syncing ? '#f5f5f5' : '#fff',
                color: '#1A73E8',
                cursor: syncing || loading ? 'not-allowed' : 'pointer',
                fontSize: 13,
              }}
            >
              {syncing ? '取得中…' : '今すぐ取得'}
            </button>
          )}
          <button
            onClick={load}
            disabled={loading}
            style={{
              padding: '8px 16px',
              borderRadius: 6,
              border: '1px solid #ddd',
              background: '#fff',
              cursor: loading ? 'not-allowed' : 'pointer',
              fontSize: 13,
            }}
          >
            {loading ? '読み込み中...' : '再読み込み'}
          </button>
        </div>
      </div>

      {error && (
        <div
          style={{
            background: '#FDECEA',
            border: '1px solid #F5C6C6',
            borderRadius: 8,
            padding: 16,
            marginBottom: 16,
            fontSize: 13,
            color: '#B71C1C',
          }}
        >
          {error}
        </div>
      )}

      {syncMessage && (
        <div
          style={{
            background: '#E8F5E9',
            border: '1px solid #A5D6A7',
            borderRadius: 8,
            padding: 12,
            marginBottom: 16,
            fontSize: 13,
            color: '#1B5E20',
          }}
        >
          {syncMessage}
        </div>
      )}

      {syncError && (
        <div
          style={{
            background: '#FDECEA',
            border: '1px solid #F5C6C6',
            borderRadius: 8,
            padding: 12,
            marginBottom: 16,
            fontSize: 13,
            color: '#B71C1C',
          }}
        >
          {syncError}
        </div>
      )}

      {needsMigration && (
        <div
          style={{
            background: '#FFF8E1',
            border: '1px solid #FFE082',
            borderRadius: 8,
            padding: 16,
            marginBottom: 16,
            fontSize: 13,
            color: '#795548',
            lineHeight: 1.8,
          }}
        >
          <strong>保存先のテーブルがまだありません（この画面は「0件」ではありません）。</strong>
          <br />
          Supabase の SQL Editor で
          <code style={{ background: '#fff', padding: '1px 6px', borderRadius: 4, margin: '0 4px' }}>
            supabase/migration-consult-bookings-booked-2026-12-01.sql
          </code>
          を実行すると、以降の申し込みがここに出ます。
        </div>
      )}

      {!calendarConfigured && (
        <div
          style={{
            background: '#EEF4FB',
            border: '1px solid #BBD3EC',
            borderRadius: 8,
            padding: 16,
            marginBottom: 16,
            fontSize: 13,
            color: '#1A4E7A',
            lineHeight: 1.8,
          }}
        >
          <strong>カレンダー未接続（設定待ち）</strong>
          <br />
          Googleカレンダーから予約を取る設定がまだ入っていないため、予約日時と突合は空で表示されます。
          設定が終わると、毎時自動で取得してこの一覧に反映します（サイトの表示には影響ありません）。
        </div>
      )}

      {calendarConfigured && !appointmentsAvailable && (
        <div
          style={{
            background: '#FFF8E1',
            border: '1px solid #FFE082',
            borderRadius: 8,
            padding: 16,
            marginBottom: 16,
            fontSize: 13,
            color: '#795548',
            lineHeight: 1.8,
          }}
        >
          <strong>予約の保存先がまだありません。</strong>
          <br />
          {appointmentsError ||
            'Supabase の SQL Editor で supabase/migration-appointments-2026-12-04.sql を実行してください。'}
        </div>
      )}

      {loading && !bookings && (
        <div style={{ textAlign: 'center', padding: 40, color: '#999' }}>読み込み中...</div>
      )}

      {bookings && (
        <>
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 8 }}>
            <div style={{ flex: '1 1 160px', background: '#f9f9f9', borderRadius: 8, padding: 16 }}>
              <div style={{ fontSize: 12, color: '#888' }}>申し込み</div>
              <div style={{ fontSize: 26, fontWeight: 700 }}>{rows.length}<span style={{ fontSize: 13, color: '#888', marginLeft: 4 }}>件</span></div>
            </div>
            <div style={{ flex: '1 1 160px', background: '#f9f9f9', borderRadius: 8, padding: 16 }}>
              <div style={{ fontSize: 12, color: '#888' }}>予約確定（カレンダー）</div>
              <div style={{ fontSize: 26, fontWeight: 700, color: '#2E7D32' }}>{counts.confirmed}<span style={{ fontSize: 13, color: '#888', marginLeft: 4 }}>件</span></div>
            </div>
            <div style={{ flex: '1 1 160px', background: '#f9f9f9', borderRadius: 8, padding: 16 }}>
              <div style={{ fontSize: 12, color: '#888' }}>「予約しました」クリック</div>
              <div style={{ fontSize: 26, fontWeight: 700, color: '#1A73E8' }}>{counts.clicked}<span style={{ fontSize: 13, color: '#888', marginLeft: 4 }}>件</span></div>
            </div>
            <div style={{ flex: '1 1 160px', background: '#f9f9f9', borderRadius: 8, padding: 16 }}>
              <div style={{ fontSize: 12, color: '#888' }}>未予約</div>
              <div style={{ fontSize: 26, fontWeight: 700, color: '#E60012' }}>{counts.unbooked}<span style={{ fontSize: 13, color: '#888', marginLeft: 4 }}>件</span></div>
            </div>
            <div style={{ flex: '1 1 160px', background: '#f9f9f9', borderRadius: 8, padding: 16 }}>
              <div style={{ fontSize: 12, color: '#888' }}>突合の候補（要確認）</div>
              <div style={{ fontSize: 26, fontWeight: 700, color: '#B26A00' }}>{counts.candidate}<span style={{ fontSize: 13, color: '#888', marginLeft: 4 }}>件</span></div>
            </div>
          </div>
          <p style={{ fontSize: 12, color: '#888', marginBottom: 16, lineHeight: 1.7 }}>
            実予約の正はGoogleカレンダー（この一覧に反映）です。「予約しました」のクリックは
            サイト側の補助的な記録で、押しただけで予約が入っていないこともあります。
            GA4の booking_click / booking_confirmed も同じく補助指標です。
          </p>

          {rows.length === 0 ? (
            <div style={{ textAlign: 'center', padding: 40, color: '#999' }}>
              まだ申し込みはありません。
            </div>
          ) : shown.length === 0 ? (
            <div style={{ textAlign: 'center', padding: 40, color: '#999' }}>
              この条件に当てはまる申し込みはありません。
            </div>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                <thead>
                  <tr>
                    <th style={thStyle}>受信日時</th>
                    <th style={thStyle}>氏名</th>
                    <th style={thStyle}>カテゴリー</th>
                    <th style={thStyle}>年齢</th>
                    <th style={thStyle}>メール</th>
                    <th style={thStyle}>希望金額</th>
                    <th style={thStyle}>アイディア・企画</th>
                    <th style={thStyle}>その他</th>
                    <th style={thStyle}>予約日時（カレンダー）</th>
                    <th style={thStyle}>予約状態</th>
                    <th style={thStyle}>突合</th>
                    <th style={thStyle}>「予約しました」クリック</th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map(b => {
                    const match = matchLabel(b.match_method);
                    const state = stateLabel(b.appointment_state);
                    const cancelledAppt = b.appointment_state === 'cancelled';
                    return (
                      <tr key={b.id}>
                        <td style={{ ...tdStyle, whiteSpace: 'nowrap' }}>{formatJst(b.created_at)}</td>
                        <td style={{ ...tdStyle, fontWeight: 700, whiteSpace: 'nowrap' }}>{b.name}</td>
                        <td style={{ ...tdStyle, whiteSpace: 'nowrap' }}>{b.category ?? '—'}</td>
                        <td style={tdStyle}>{b.age ?? '—'}</td>
                        <td style={tdStyle}>
                          <a href={`mailto:${b.email}`} style={{ color: '#1A73E8' }}>
                            {b.email}
                          </a>
                        </td>
                        <td style={{ ...tdStyle, whiteSpace: 'nowrap' }}>{b.amount || '—'}</td>
                        <td style={{ ...tdStyle, minWidth: 260, whiteSpace: 'pre-wrap' }}>{b.idea || '—'}</td>
                        <td style={{ ...tdStyle, minWidth: 200, whiteSpace: 'pre-wrap' }}>{b.other || '—'}</td>
                        <td style={{ ...tdStyle, whiteSpace: 'nowrap' }}>
                          {b.appointment_start_at ? (
                            <span
                              style={{
                                textDecoration: cancelledAppt ? 'line-through' : 'none',
                                color: cancelledAppt ? '#999' : '#111',
                              }}
                            >
                              {formatJst(b.appointment_start_at)}
                            </span>
                          ) : (
                            <span style={{ color: '#999' }}>—</span>
                          )}
                          {b.appointment_start_at && (
                            <span style={{ marginLeft: 6, fontSize: 11, color: state.color }}>
                              {state.text}
                            </span>
                          )}
                        </td>
                        <td style={{ ...tdStyle, whiteSpace: 'nowrap' }}>
                          <select
                            value={b.appointment_status ?? ''}
                            disabled={savingId === b.id}
                            onChange={e => void updateStatus(b.id, e.target.value)}
                            style={{
                              padding: '4px 6px',
                              borderRadius: 4,
                              border: '1px solid #ddd',
                              background: '#fff',
                              fontSize: 12,
                            }}
                          >
                            <option value="">未取得</option>
                            {APPOINTMENT_STATUSES.map(s => (
                              <option key={s} value={s}>
                                {s}
                              </option>
                            ))}
                          </select>
                          {savingId === b.id && (
                            <span style={{ marginLeft: 4, fontSize: 11, color: '#888' }}>保存中…</span>
                          )}
                          {b.appointment_status === '実施' && b.implemented_at && (
                            <div style={{ fontSize: 11, color: '#888', marginTop: 2 }}>
                              実施 {formatJst(b.implemented_at)}
                            </div>
                          )}
                          {rowErrors[b.id] && (
                            <div style={{ fontSize: 11, color: '#B71C1C', marginTop: 2, maxWidth: 220 }}>
                              {rowErrors[b.id]}
                            </div>
                          )}
                        </td>
                        <td style={{ ...tdStyle, whiteSpace: 'nowrap', color: match.color, fontWeight: 700 }}>
                          {match.text}
                          {b.match_method === 'time_window' && (
                            <div style={{ fontSize: 11, color: '#888', fontWeight: 400 }}>
                              時刻が近いだけ
                            </div>
                          )}
                        </td>
                        <td style={{ ...tdStyle, whiteSpace: 'nowrap' }}>
                          {b.booked_at ? (
                            <span style={{ color: '#1A73E8' }}>{formatJst(b.booked_at)}</span>
                          ) : (
                            <span style={{ color: '#999' }}>—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  );
}
