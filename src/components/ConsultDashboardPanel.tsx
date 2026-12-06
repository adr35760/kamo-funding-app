'use client';

import { useCallback, useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import type {
  ConsultDashboardData,
  Distribution,
  MonthPoint,
  UpcomingDay,
} from '@/lib/consult-dashboard';

/**
 * 管理画面「ダッシュボード」タブ（個別相談）。
 *
 * 2026-12-06 t iku依頼。`/admin` の「相談（/consult）」タブの隣に置く。
 *
 * 🔴 数字はすべて `/api/admin/consult/dashboard` の集計値。
 *    この画面では再計算しない（定義が2か所に分かれると必ずズレる）。
 *    指標の定義は src/lib/consult-dashboard.ts の先頭コメントが正。
 *
 * 🔴 「読めなかった」と「0件」を混同しない。API が available=false を返したら
 *    数字を出さず、注記だけを出す（0件と誤読させない）。
 *
 * 🔴 成約（スポット／フル／ENT）は「相談（/consult）」タブで記録した実数。
 *    定義（成約＝contract_status='成約'、金額＝contract_amount の合計、成約日基準で月に計上）は
 *    src/lib/consult-dashboard.ts の先頭コメントが正。ここでは再計算しない。
 *    🔴 記録列が無いDB（SQL未実行）だけ未計測（0 ではなく「—」）で出し、注記を添える。
 *
 * PII は受け取らない・出さない。直近の予定も「日付・時刻・件数」だけ。
 */

const C = {
  navy: '#1A2332',
  red: '#E60012',
  gold: '#D4A017',
  gray: '#666',
  lightGray: '#999',
  track: '#f0f0f0',
  border: '#eee',
  green: '#2E7D32',
};

const cardStyle: CSSProperties = {
  background: '#fff',
  border: `1px solid ${C.border}`,
  borderRadius: 8,
  padding: 16,
};

const thinNum: CSSProperties = { fontVariantNumeric: 'tabular-nums' };

function num(v: number | null | undefined): string {
  if (v === null || v === undefined) return '—';
  return v.toLocaleString('ja-JP');
}

/** 金額を「1,200万円」の形にする（0 は 0円） */
function amountText(yen: number | null | undefined): string {
  if (yen === null || yen === undefined) return '—';
  if (yen === 0) return '0円';
  if (yen >= 100_000_000) return `${Math.round((yen / 100_000_000) * 10) / 10}億円`;
  if (yen >= 10_000) return `${Math.round((yen / 10_000) * 10) / 10}万円`;
  return `${yen.toLocaleString('ja-JP')}円`;
}

function rate(numerator: number, denominator: number): string {
  if (!denominator) return '—';
  return `${Math.round((numerator / denominator) * 1000) / 10}%`;
}

function deltaText(current: number, prev: number): { text: string; color: string } {
  const d = current - prev;
  if (d === 0) return { text: '±0', color: C.lightGray };
  return { text: d > 0 ? `+${d}` : `${d}`, color: d > 0 ? C.green : C.red };
}

function dateLabel(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('ja-JP', {
    timeZone: 'Asia/Tokyo',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/** 「前月同期間」の表示（例: 11/1〜11/7） */
function weekdayRange(month: { dayOfMonth: number; key: string }): string {
  const [y, m] = month.key.split('-').map(Number);
  const prevM = new Date(Date.UTC(y, m - 2, 1)).getUTCMonth() + 1;
  return `${prevM}/1〜${prevM}/${month.dayOfMonth}`;
}

/* ------------------------------------------------------------------ */

function Card({ children, style }: { children: ReactNode; style?: CSSProperties }) {
  return <div style={{ ...cardStyle, ...style }}>{children}</div>;
}

function SectionTitle({ children, note }: { children: ReactNode; note?: string }) {
  return (
    <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
      <div style={{ fontSize: 15, fontWeight: 900, color: C.navy }}>{children}</div>
      {note && <div style={{ fontSize: 12, color: C.lightGray }}>{note}</div>}
    </div>
  );
}

/** 横棒の内訳（ラベル・件数・割合） */
function DistRows({
  rows,
  emptyText = 'データがありません',
  barColor = C.gold,
  labelWidth = 104,
}: {
  rows: Distribution[];
  emptyText?: string;
  barColor?: string;
  labelWidth?: number;
}) {
  if (rows.length === 0) {
    return <div style={{ fontSize: 13, color: C.lightGray }}>{emptyText}</div>;
  }
  return (
    <div>
      {rows.map((row) => (
        <div key={row.key} style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6, fontSize: 12 }}>
          <span
            title={row.label}
            style={{
              flex: `0 0 ${labelWidth}px`,
              width: labelWidth,
              color: C.gray,
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {row.label}
          </span>
          <span
            style={{
              flex: '1 1 auto',
              minWidth: 24,
              background: C.track,
              borderRadius: 4,
              height: 10,
              overflow: 'hidden',
            }}
          >
            <span
              style={{
                display: 'block',
                width: `${Math.min(100, row.percent)}%`,
                height: '100%',
                background: barColor,
                borderRadius: 4,
              }}
            />
          </span>
          <span
            style={{ flex: '0 0 76px', width: 76, textAlign: 'right', whiteSpace: 'nowrap', ...thinNum }}
          >
            {num(row.count)}件<span style={{ color: C.lightGray, fontSize: 10 }}> {row.percent}%</span>
          </span>
        </div>
      ))}
    </div>
  );
}

/** ファネルの1段（件数と率） */
function FunnelCard({
  label,
  count,
  rateLabel,
  prevSame,
  emphasis,
  foot,
  unknown,
}: {
  label: string;
  count: number;
  rateLabel?: string;
  prevSame: number;
  emphasis?: boolean;
  /** カード下の小さな補足（成約金額など） */
  foot?: string;
  /** 記録欄が無く数えられない（0 と区別して「—」で出す） */
  unknown?: boolean;
}) {
  const d = deltaText(count, prevSame);
  return (
    <div
      style={{
        flex: '1 1 150px',
        minWidth: 140,
        background: emphasis ? '#FFFDF5' : '#fff',
        border: `1px solid ${emphasis ? '#F2E6B8' : C.border}`,
        borderRadius: 8,
        padding: '14px 16px',
      }}
    >
      <div style={{ fontSize: 12, color: C.gray, marginBottom: 2 }}>{label}</div>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 4 }}>
        <span style={{ fontSize: 30, fontWeight: 900, color: emphasis ? '#8A6D1F' : C.navy, ...thinNum }}>
          {unknown ? '—' : num(count)}
        </span>
        <span style={{ fontSize: 12, color: C.gray }}>件</span>
      </div>
      {rateLabel && <div style={{ fontSize: 12, color: C.navy, marginTop: 2 }}>{rateLabel}</div>}
      {foot && <div style={{ fontSize: 11, color: C.gray, marginTop: 2 }}>{foot}</div>}
      {!unknown && (
        <div style={{ fontSize: 11, color: C.lightGray, marginTop: 4 }}>
          前月同期間 {num(prevSame)}件
          <span style={{ marginLeft: 4, color: d.color, fontWeight: 700 }}>{d.text}</span>
        </div>
      )}
    </div>
  );
}

/** 目標に対する進捗の1行 */
function TargetRowView({
  label,
  actual,
  target,
  measured,
}: {
  label: string;
  actual: number | null;
  target: number;
  measured: boolean;
}) {
  const achieved = measured && actual !== null && actual >= target;
  const gap = measured && actual !== null ? target - actual : null;
  const width = measured && actual !== null && target > 0 ? Math.min(100, (actual / target) * 100) : 0;
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8, fontSize: 12 }}>
      <span style={{ flex: '0 0 92px', width: 92, color: measured ? C.navy : C.lightGray, fontWeight: measured ? 700 : 400 }}>
        {label}
      </span>
      <span style={{ flex: '1 1 auto', minWidth: 40, background: C.track, borderRadius: 4, height: 10, overflow: 'hidden' }}>
        <span
          style={{
            display: 'block',
            width: `${width}%`,
            height: '100%',
            background: achieved ? C.green : C.gold,
            borderRadius: 4,
          }}
        />
      </span>
      <span style={{ flex: '0 0 auto', width: 76, textAlign: 'right', ...thinNum }}>
        <strong style={{ fontSize: 13 }}>{measured ? num(actual) : '—'}</strong>
        <span style={{ color: C.lightGray }}> / {num(target)}</span>
      </span>
      <span style={{ flex: '0 0 auto', width: 66, textAlign: 'right', whiteSpace: 'nowrap', ...thinNum }}>
        {!measured ? (
          <span style={{ color: C.lightGray }}>未計測</span>
        ) : achieved ? (
          <span style={{ color: C.green, fontWeight: 700 }}>達成</span>
        ) : (
          <span style={{ color: C.red }}>あと{gap}件</span>
        )}
      </span>
    </div>
  );
}

/** 直近12か月の推移（ライブラリを足さずCSSの縦棒で描く） */
function MonthlyChart({ monthly }: { monthly: MonthPoint[] }) {
  const max = Math.max(
    1,
    ...monthly.map((m) => Math.max(m.applications, m.booked, m.implemented, m.cancelled))
  );
  const H = 96;
  const series: { key: keyof Pick<MonthPoint, 'applications' | 'booked' | 'implemented' | 'cancelled'>; label: string; color: string }[] = [
    { key: 'applications', label: '申込', color: C.navy },
    { key: 'booked', label: '予約', color: C.gold },
    { key: 'implemented', label: '実施', color: C.red },
    { key: 'cancelled', label: 'キャンセル', color: '#BBBBBB' },
  ];
  return (
    <div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
        {series.map((s) => (
          <span key={s.key} style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11, color: C.gray }}>
            <span style={{ width: 8, height: 8, borderRadius: 2, background: s.color, display: 'inline-block' }} />
            {s.label}
          </span>
        ))}
      </div>
      <div style={{ display: 'flex', gap: 2, alignItems: 'flex-end' }}>
        {monthly.map((m) => (
          <div key={m.key} style={{ flex: '1 1 0', minWidth: 0, display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
            <div
              title={`${m.year}年${m.label} 申込${m.applications}・予約${m.booked}・実施${m.implemented}・キャンセル${m.cancelled}`}
              style={{
                display: 'flex',
                alignItems: 'flex-end',
                justifyContent: 'center',
                gap: 1,
                height: H,
                width: '100%',
              }}
            >
              {series.map((s) => {
                const v = m[s.key];
                return (
                  <span
                    key={s.key}
                    style={{
                      flex: '1 1 0',
                      maxWidth: 6,
                      minWidth: 1,
                      height: v > 0 ? Math.max(2, Math.round((v / max) * H)) : 1,
                      background: v > 0 ? s.color : '#E8E8E8',
                      borderRadius: '2px 2px 0 0',
                      display: 'block',
                    }}
                  />
                );
              })}
            </div>
            <div
              style={{
                fontSize: 10,
                marginTop: 4,
                color: m.isCurrent ? C.red : C.gray,
                fontWeight: m.isCurrent ? 900 : 400,
                whiteSpace: 'nowrap',
              }}
            >
              {m.month}
            </div>
          </div>
        ))}
      </div>
      <div style={{ fontSize: 11, color: C.lightGray, marginTop: 2 }}>
        {monthly[0]?.year}年{monthly[0]?.label}〜{monthly[monthly.length - 1]?.label}（月）／棒の高さは最大値に対する相対
      </div>

      <details style={{ marginTop: 8 }}>
        <summary style={{ fontSize: 12, color: C.gray, cursor: 'pointer' }}>数値で見る</summary>
        <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: 8, fontSize: 12, tableLayout: 'fixed' }}>
          <thead>
            <tr style={{ color: C.gray }}>
              <th style={{ textAlign: 'left', padding: 4 }}>月</th>
              <th style={{ textAlign: 'right', padding: 4 }}>申込</th>
              <th style={{ textAlign: 'right', padding: 4 }}>予約</th>
              <th style={{ textAlign: 'right', padding: 4 }}>実施</th>
              <th style={{ textAlign: 'right', padding: 4 }}>取消</th>
            </tr>
          </thead>
          <tbody>
            {monthly.map((m) => (
              <tr key={m.key} style={{ borderTop: `1px solid ${C.track}`, ...thinNum }}>
                <td style={{ padding: 4, color: m.isCurrent ? C.red : C.navy, fontWeight: m.isCurrent ? 700 : 400 }}>
                  {m.month}
                </td>
                <td style={{ padding: 4, textAlign: 'right' }}>{num(m.applications)}</td>
                <td style={{ padding: 4, textAlign: 'right' }}>{num(m.booked)}</td>
                <td style={{ padding: 4, textAlign: 'right' }}>{num(m.implemented)}</td>
                <td style={{ padding: 4, textAlign: 'right' }}>{num(m.cancelled)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}

/** 今後7日の予定（時刻と件数だけ） */
function UpcomingList({ days, total }: { days: UpcomingDay[]; total: number }) {
  if (days.length === 0) {
    return (
      <div style={{ fontSize: 13, color: C.lightGray }}>
        今後7日の予定はありません（カレンダーが未接続のときは予定が入りません）。
      </div>
    );
  }
  return (
    <div>
      <div style={{ fontSize: 12, color: C.gray, marginBottom: 8 }}>合計 {num(total)}件</div>
      {days.map((day) => {
        const shown = day.slots.slice(0, 8);
        const rest = day.slots.length - shown.length;
        return (
          <div
            key={`${day.dateLabel}-${day.weekday}`}
            style={{ display: 'flex', gap: 8, alignItems: 'flex-start', padding: '6px 0', borderTop: `1px solid ${C.track}`, fontSize: 12 }}
          >
            <span style={{ flex: '0 0 118px', width: 118, fontWeight: 700, color: C.navy, whiteSpace: 'nowrap', ...thinNum }}>
              {day.dateLabel}
              <span style={{ color: C.lightGray, fontWeight: 400 }}>（{day.weekday}）</span>
              <span style={{ marginLeft: 6, color: C.gold, fontWeight: 700 }}>{day.count}件</span>
            </span>
            <span style={{ flex: '1 1 auto', color: C.gray, lineHeight: 1.7 }}>
              {shown.map((s, i) => (
                <span key={`${s.time}-${i}`} style={{ marginRight: 8, whiteSpace: 'nowrap', ...thinNum }}>
                  {s.time}
                  {s.tentative && <span style={{ color: C.gold, fontSize: 10 }}>（仮）</span>}
                </span>
              ))}
              {rest > 0 && <span style={{ color: C.lightGray }}>ほか{rest}件</span>}
            </span>
          </div>
        );
      })}
    </div>
  );
}

/** 今月と前月のファネル（件数と転換率） */
function FunnelSection({ data }: { data: ConsultDashboardData }) {
  const { funnel, previous } = data;
  return (
    <Card>
      <SectionTitle note={`申込＝${data.month.label}に申し込んだ人。成約だけは${data.month.label}に成約した人（成約日基準）。前月同期間（${weekdayRange(data.month)}）と比べています`}>
        今月のファネル
      </SectionTitle>
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 12 }}>
        <FunnelCard label="申込（診断）" count={funnel.applications} prevSame={previous.samePeriod.applications} />
        <FunnelCard
          label="予約"
          count={funnel.booked}
          rateLabel={`予約率 ${rate(funnel.booked, funnel.applications)}`}
          prevSame={previous.samePeriod.booked}
        />
        <FunnelCard
          label="実施"
          count={funnel.implemented}
          rateLabel={`実施率 ${rate(funnel.implemented, funnel.booked)}`}
          prevSame={previous.samePeriod.implemented}
        />
        <FunnelCard
          label="成約（成約日基準）"
          count={data.contracts.month.count}
          unknown={!data.contracts.available}
          rateLabel={
            data.contracts.available
              ? `実施→成約 ${rate(data.contracts.month.count, funnel.implemented)}`
              : '実施→成約 —'
          }
          prevSame={data.contracts.previousSame.count}
          emphasis
          foot={
            data.contracts.available
              ? `成約金額 ${amountText(data.contracts.month.amount)}`
              : '記録欄が未作成'
          }
        />
      </div>
      <div style={{ fontSize: 12, color: C.gray, lineHeight: 1.8 }}>
        申込→実施 <strong style={{ color: C.navy }}>{rate(funnel.implemented, funnel.applications)}</strong>
        {' '}（申込{num(funnel.applications)}件中 実施{num(funnel.implemented)}件）
        <br />
        前月合計（{previous.label}）: 申込{num(previous.full.applications)}・予約{num(previous.full.booked)}・実施
        {num(previous.full.implemented)}・キャンセル{num(previous.full.cancelled)}
        {data.contracts.available && (
          <>
            <br />
            成約 {num(data.contracts.month.count)}件／{amountText(data.contracts.month.amount)}
            <span style={{ color: C.lightGray }}>
              （前月同期間 {num(data.contracts.previousSame.count)}件・{amountText(data.contracts.previousSame.amount)}）
            </span>
            ／失注 {num(data.contracts.month.lost)}件・保留 {num(data.contracts.month.hold)}件
          </>
        )}
      </div>
    </Card>
  );
}

/* ------------------------------------------------------------------ */

export interface ConsultDashboardViewProps {
  data: ConsultDashboardData | null;
  loading?: boolean;
  error?: string;
  onReload?: () => void;
}

/** 画面の描画だけ（取得は下の Panel。モック確認でもこの View を使う） */
export function ConsultDashboardView({ data, loading, error, onReload }: ConsultDashboardViewProps) {
  if (loading) {
    return <div style={{ textAlign: 'center', padding: 40, color: C.lightGray }}>読み込み中...</div>;
  }
  if (error || !data) {
    return (
      <div style={{ background: '#FFF5F5', border: '1px solid #FFD6D6', borderRadius: 8, padding: 16, fontSize: 13, color: '#C0392B' }}>
        {error || '集計を取得できませんでした'}（「0件」ではありません。再読み込みしてください）
        {onReload && (
          <button
            onClick={onReload}
            style={{ marginTop: 10, display: 'block', padding: '8px 16px', borderRadius: 6, border: '1px solid #ddd', background: '#fff', color: C.gray, fontSize: 13, cursor: 'pointer' }}
          >
            再読み込み
          </button>
        )}
      </div>
    );
  }

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8, flexWrap: 'wrap', marginBottom: 14 }}>
        <div>
          <h2 style={{ fontSize: 18, fontWeight: 700, marginBottom: 4 }}>個別相談ダッシュボード</h2>
          <p style={{ fontSize: 13, color: C.gray }}>
            {data.month.label}（{data.month.dayOfMonth}日時点）の申込から成約までを1画面で見ます。
          </p>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span style={{ fontSize: 11, color: C.lightGray }}>更新 {dateLabel(data.generatedAt)}</span>
          {onReload && (
            <button
              onClick={onReload}
              style={{ padding: '8px 16px', borderRadius: 6, border: '1px solid #ddd', background: '#fff', color: C.gray, fontSize: 13, cursor: 'pointer' }}
            >
              再読み込み
            </button>
          )}
        </div>
      </div>

      {data.notices.length > 0 && (
        <div style={{ background: '#FFF8E1', border: '1px solid #E6D9A8', borderRadius: 8, padding: '12px 16px', marginBottom: 16, fontSize: 12, lineHeight: 1.7 }}>
          {data.notices.map((n) => (
            <div key={n}>⚠️ {n}</div>
          ))}
        </div>
      )}

      {!data.available ? (
        <Card>
          <div style={{ fontSize: 13, color: C.gray }}>
            集計に必要なデータを読めませんでした。上の案内を確認してください（<strong>申込0件ではありません</strong>）。
          </div>
        </Card>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <FunnelSection data={data} />

          {/* KPI */}
          <Card>
            <SectionTitle note={data.targets ? data.targets.label : 'この月の目標は未設定です'}>
              目標との差（あと何件）
            </SectionTitle>
            {data.targets ? (
              <div>
                {data.targets.rows.map((row) => (
                  <TargetRowView
                    key={row.key}
                    label={row.label}
                    actual={row.actual}
                    target={row.target}
                    measured={row.measured}
                  />
                ))}
                {data.contracts.available ? (
                  <div style={{ marginTop: 10, paddingTop: 10, borderTop: `1px solid ${C.track}` }}>
                    <div style={{ fontSize: 12, fontWeight: 700, color: C.navy, marginBottom: 4 }}>
                      今月の成約の内訳（成約日基準）
                    </div>
                    <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', fontSize: 12, ...thinNum }}>
                      {data.contracts.month.byType.map(t => (
                        <div key={t.key}>
                          <span style={{ color: C.gray }}>{t.label}</span>{' '}
                          <strong style={{ fontSize: 13 }}>{num(t.count)}件</strong>{' '}
                          <span style={{ color: C.lightGray }}>{amountText(t.amount)}</span>
                        </div>
                      ))}
                      <div style={{ color: C.lightGray }}>
                        失注 {num(data.contracts.month.lost)}件・保留 {num(data.contracts.month.hold)}件
                        {data.contracts.month.undated > 0 && `・成約日なし ${num(data.contracts.month.undated)}件`}
                      </div>
                    </div>
                    <div style={{ fontSize: 11, color: C.lightGray, marginTop: 4, lineHeight: 1.7 }}>
                      記録は「相談（/consult）」タブの「成約」列から。月に計上するのは成約日（失注は失注日）で数えています。
                    </div>
                  </div>
                ) : (
                  <div style={{ fontSize: 11, color: C.lightGray, marginTop: 6, lineHeight: 1.7 }}>
                    成約（スポット・フル・ENT）は記録欄がまだDBにないため未計測です（SQLを1本実行すると記録できます）。目標の数字は残しています。
                  </div>
                )}
              </div>
            ) : (
              <div style={{ fontSize: 13, color: C.gray }}>
                この月の目標は設定されていません（暫定KPIは2026年12月分のみ）。
              </div>
            )}
          </Card>

          {/* 月次推移 */}
          <Card>
            <SectionTitle note="その月に申し込んだ人が、その後どうなったか（申込月ごとの集計）">
              直近12か月の推移
            </SectionTitle>
            <MonthlyChart monthly={data.monthly} />
          </Card>

          {/* 入口別・金額帯 */}
          <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>
            <Card style={{ flex: '1 1 300px', minWidth: 260 }}>
              <SectionTitle note="今月の申込">入口別（source）</SectionTitle>
              <DistRows rows={data.sources} emptyText="今月の申込はまだありません" />
              <div style={{ fontSize: 11, color: C.lightGray, marginTop: 8, lineHeight: 1.7 }}>
                /consult のフォームは source が「consult」固定です。トップ・LPの診断フォームは別テーブルに保存されるため、
                このファネルの予約・実施には入りません（下の「参考」に別枠で出しています）。
              </div>
            </Card>
            <Card style={{ flex: '1 1 300px', minWidth: 260 }}>
              <SectionTitle note="自由記入を金額帯に丸めたもの">希望金額の内訳</SectionTitle>
              <DistRows rows={data.amounts} emptyText="今月の申込はまだありません" barColor={C.navy} />
            </Card>
          </div>

          {/* 属性 */}
          <Card>
            <SectionTitle note="今月の申込（任意項目のため未入力は「未入力」）">相談前の状況と属性</SectionTitle>
            <div style={{ display: 'flex', gap: 20, flexWrap: 'wrap' }}>
              <div style={{ flex: '1 1 240px', minWidth: 220 }}>
                <div style={{ fontSize: 12, fontWeight: 700, color: C.navy, marginBottom: 6 }}>現在の状況</div>
                <DistRows rows={data.statuses} emptyText="—" barColor="#8A6D1F" labelWidth={116} />
              </div>
              <div style={{ flex: '1 1 240px', minWidth: 220 }}>
                <div style={{ fontSize: 12, fontWeight: 700, color: C.navy, marginBottom: 6 }}>年齢帯</div>
                <DistRows rows={data.ages} emptyText="—" barColor={C.gold} />
              </div>
              <div style={{ flex: '1 1 240px', minWidth: 220 }}>
                <div style={{ fontSize: 12, fontWeight: 700, color: C.navy, marginBottom: 6 }}>男女</div>
                <DistRows rows={data.genders} emptyText="—" barColor="#B07A5A" />
              </div>
            </div>
            <div style={{ fontSize: 11, color: C.lightGray, marginTop: 4 }}>
              件数が少ない月は参考程度に見てください（1件で割合が大きく動きます）。
            </div>
          </Card>

          {/* 今後7日・フォロー */}
          <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>
            <Card style={{ flex: '1 1 340px', minWidth: 260 }}>
              <SectionTitle note="カレンダーの実予約（キャンセル除く・時刻だけ）">今後7日の相談予定</SectionTitle>
              <UpcomingList days={data.upcoming} total={data.upcomingTotal} />
            </Card>
            <Card style={{ flex: '1 1 280px', minWidth: 240 }}>
              <SectionTitle>キャンセル・フォロー漏れ</SectionTitle>
              <div style={{ display: 'flex', gap: 20, flexWrap: 'wrap', marginBottom: 10 }}>
                <div>
                  <div style={{ fontSize: 12, color: C.gray }}>キャンセル（今月）</div>
                  <div style={{ fontSize: 26, fontWeight: 900, color: data.cancelledThisMonth > 0 ? C.red : C.navy, ...thinNum }}>
                    {num(data.cancelledThisMonth)}
                    <span style={{ fontSize: 12, fontWeight: 400, color: C.gray, marginLeft: 2 }}>件</span>
                  </div>
                </div>
                <div>
                  <div style={{ fontSize: 12, color: C.gray }}>予約したが実施記録なし</div>
                  <div style={{ fontSize: 26, fontWeight: 900, color: data.followUp.total > 0 ? '#B26A00' : C.navy, ...thinNum }}>
                    {num(data.followUp.total)}
                    <span style={{ fontSize: 12, fontWeight: 400, color: C.gray, marginLeft: 2 }}>件</span>
                  </div>
                </div>
              </div>
              <div style={{ fontSize: 11, color: C.lightGray, lineHeight: 1.7 }}>
                予定日が過ぎたもの {num(data.followUp.past)}件／予定日が分からないもの（カレンダー未突合）{' '}
                {num(data.followUp.unknownDate)}件。未来の予定は含みません。
                「相談（/consult）」タブで実施に更新すると減ります。
              </div>
            </Card>
          </div>

          {/* 参考（ファネル外） */}
          {((data.otherSources && data.otherSources.length > 0) || data.inquiries) && (
            <Card>
              <SectionTitle note="このファネル（予約・実施）には含めていません">参考：ほかの入口</SectionTitle>
              <div style={{ display: 'flex', gap: 20, flexWrap: 'wrap' }}>
                {data.otherSources && (
                  <div style={{ flex: '1 1 260px', minWidth: 220 }}>
                    <div style={{ fontSize: 12, fontWeight: 700, color: C.navy, marginBottom: 6 }}>
                      トップ・LPの診断フォーム（今月 {num(data.otherTotal)}件）
                    </div>
                    <DistRows rows={data.otherSources} emptyText="今月の申込はまだありません" barColor="#4A6FA5" />
                  </div>
                )}
                {data.inquiries && (
                  <div style={{ flex: '1 1 260px', minWidth: 220 }}>
                    <div style={{ fontSize: 12, fontWeight: 700, color: C.navy, marginBottom: 6 }}>
                      お問い合わせ /contact（今月 {num(data.inquiries.thisMonth)}件）
                    </div>
                    <DistRows rows={data.inquiries.byKind} emptyText="今月のお問い合わせはまだありません" barColor="#7A8B99" />
                  </div>
                )}
              </div>
            </Card>
          )}

          <div style={{ fontSize: 11, color: C.lightGray, lineHeight: 1.8, paddingBottom: 8 }}>
            数字の定義: 申込＝consult_bookings.created_at／予約＝booked_at またはカレンダーの実予約（cancelled除く）／
            実施＝implemented_at または appointment_status「実施」／キャンセル＝appointment_status「キャンセル」。
            <br />
            成約＝契約の結果が「成約」の相談。金額は成約金額の合計（円・税込）。申込・予約・実施は申込月で数えますが、
            <strong>成約だけは成約日（失注は失注日）で数えます</strong>。失注・保留は件数だけ出し、金額には入れません。
          </div>
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */

export default function ConsultDashboardPanel() {
  const [data, setData] = useState<ConsultDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/admin/consult/dashboard');
      const json = (await res.json().catch(() => ({}))) as ConsultDashboardData & { error?: string };
      if (!res.ok || !json.ok) {
        setData(null);
        setError(json.error || '集計を取得できませんでした');
      } else {
        setData(json);
      }
    } catch {
      setData(null);
      setError('集計を取得できませんでした（通信エラー）');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return <ConsultDashboardView data={data} loading={loading} error={error} onReload={load} />;
}
