'use client';

import { useEffect, useState } from 'react';

/**
 * 管理画面「相談（/consult）」タブ。
 *
 * 予約前アンケート（/consult）の申し込みを一覧する。2026-12-01 t iku依頼。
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
  booked_at: string | null;
}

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

function formatJst(iso: string | null): string {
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

export default function ConsultBookingsPanel() {
  const [bookings, setBookings] = useState<ConsultBooking[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [needsMigration, setNeedsMigration] = useState(false);
  const [showUnbookedOnly, setShowUnbookedOnly] = useState(false);

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/admin/consult');
      const json = (await res.json()) as {
        ok?: boolean;
        bookings?: ConsultBooking[];
        needsMigration?: boolean;
        error?: string;
      };
      if (!res.ok || !json.ok) {
        setBookings(null);
        setError(json.error || '相談の申し込みを取得できませんでした');
      } else {
        setBookings(json.bookings ?? []);
        setNeedsMigration(Boolean(json.needsMigration));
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

  const rows = bookings ?? [];
  const shown = showUnbookedOnly ? rows.filter(b => !b.booked_at) : rows;
  const bookedCount = rows.filter(b => b.booked_at).length;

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
            予約前アンケートの送信内容です。右端の「予約」が済みかどうかで、日程まで入った人を選べます。
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <label style={{ fontSize: 13, color: '#666', display: 'flex', gap: 6, alignItems: 'center' }}>
            <input
              type="checkbox"
              checked={showUnbookedOnly}
              onChange={e => setShowUnbookedOnly(e.target.checked)}
            />
            未予約だけ表示
          </label>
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

      {loading && !bookings && (
        <div style={{ textAlign: 'center', padding: 40, color: '#999' }}>読み込み中...</div>
      )}

      {bookings && (
        <>
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 16 }}>
            <div style={{ flex: '1 1 160px', background: '#f9f9f9', borderRadius: 8, padding: 16 }}>
              <div style={{ fontSize: 12, color: '#888' }}>申し込み</div>
              <div style={{ fontSize: 26, fontWeight: 700 }}>{rows.length}<span style={{ fontSize: 13, color: '#888', marginLeft: 4 }}>件</span></div>
            </div>
            <div style={{ flex: '1 1 160px', background: '#f9f9f9', borderRadius: 8, padding: 16 }}>
              <div style={{ fontSize: 12, color: '#888' }}>日程まで確定</div>
              <div style={{ fontSize: 26, fontWeight: 700, color: '#2E7D32' }}>{bookedCount}<span style={{ fontSize: 13, color: '#888', marginLeft: 4 }}>件</span></div>
            </div>
            <div style={{ flex: '1 1 160px', background: '#f9f9f9', borderRadius: 8, padding: 16 }}>
              <div style={{ fontSize: 12, color: '#888' }}>未予約</div>
              <div style={{ fontSize: 26, fontWeight: 700, color: '#E60012' }}>{rows.length - bookedCount}<span style={{ fontSize: 13, color: '#888', marginLeft: 4 }}>件</span></div>
            </div>
          </div>

          {rows.length === 0 ? (
            <div style={{ textAlign: 'center', padding: 40, color: '#999' }}>
              まだ申し込みはありません。
            </div>
          ) : shown.length === 0 ? (
            <div style={{ textAlign: 'center', padding: 40, color: '#999' }}>
              未予約の申し込みはありません（すべて日程まで確定しています）。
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
                    <th style={thStyle}>予約</th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map(b => (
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
                        {b.booked_at ? (
                          <span style={{ color: '#2E7D32', fontWeight: 700 }}>済</span>
                        ) : (
                          <span style={{ color: '#E60012', fontWeight: 700 }}>未</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  );
}
