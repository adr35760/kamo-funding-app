'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { sourceLabel } from '@/lib/consult-dashboard';
import {
  CONSULT_MAIL_TEMPLATES,
  buildConsultMail,
  consultMailTemplateMeta,
  isConsultMailTemplateAllowed,
  type ConsultMailTemplateId,
  type ConsultMailTemplateGroup,
} from '@/lib/consult-mail';
import {
  currentStage,
  historyKindMeta,
  nextAction,
  sortHistory,
  stageDates,
  type ConsultHistoryItem,
} from '@/lib/consult-history';
import styles from './ConsultBookingsPanel.module.css';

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
 *
 * 2026-12-06 追加（t iku「成約の記録欄も作って」）:
 *   「成約」列（成約・種別・金額／失注／—）と、行ごとに開く成約の入力欄を足した。
 *   🔴 成約の定義（月の計上）は src/lib/consult-dashboard.ts の先頭コメントが正。
 *
 * 2026-12-07 追加（t iku「説明会参加／セミナー参加／交流会参加ボタン…メールが送れるように」）:
 *   1) 行ごとに**参加区分のトグル**（説明会／セミナー／交流会・複数可）
 *   2) 一覧に「参加」「最終連絡」の列
 *   3) 行ごとのメール送信 → **宛先・件名・本文のプレビュー** → 送信
 *
 * 2026-12-07 追加（t iku「相談タブを3点改善」＝この改修）:
 *   ① 申込→予約→実施／キャンセル→成約の流れを追えるようにした
 *      - 一覧に 申込／予約／実施／成約 の**日付の列**（各段の日付が一目で分かる）
 *      - 「今の状態」と「次にやること」の列（1行見ただけで次に何をするか分かる）
 *      - 行ごとの**履歴パネル**（いつ何が変わったかの時系列。consult_booking_events）
 *      - 管理画面での変更（予約状態・参加・メモ・成約・メール送信）は自動で履歴に残る
 *   ② 長文（アイディア・企画／その他）は**3行で省略**し「もっと見る」で全文を開く。
 *      行の高さ・列幅を揃え、PC は表／スマホはカード（CSSモジュールのメディアクエリ）。
 *   ③ 一覧から**メールを送れる**ようにした（既存の4種＋リマインド前日・当日＋未予約フォロー）。
 *      種別ごとの**前回送信日時**を出して二重送信を防ぐ。送信はプレビューを見てから。
 *      🔴 文面はサーバーと同じ関数（consult-mail.ts）で作り、プレビューと送信内容を一致させる。
 *
 * 🔴 SQL（migration-consult-history-mail-2026-12-07.sql）未実行のDBでは
 *    historyAvailable=false / mailLogAvailable=false が返る。画面は使える範囲で動かし、
 *    実行するSQLを案内する（「書いたのに残らない」を起こさない）。
 */

interface ConsultBooking {
  id: string;
  created_at: string;
  name: string;
  gender: string | null;
  status: string;
  age: number | null;
  email: string;
  category: string | null;
  idea: string | null;
  amount: string | null;
  other: string | null;
  source: string | null;
  booked_at: string | null;
  appointment_status?: string | null;
  implemented_at?: string | null;
  appointment_start_at?: string | null;
  appointment_end_at?: string | null;
  appointment_state?: string | null;
  match_method?: string | null;
  contract_status?: string | null;
  contract_type?: string | null;
  contract_amount?: number | null;
  contracted_at?: string | null;
  contract_note?: string | null;
  event_tags?: string[] | null;
  last_contacted_at?: string | null;
  contact_note?: string | null;
  /** スプレッドシートの「ランク」（2026-12-12・SQL未実行のDBでは無い） */
  rank?: string | null;
}

/** 種別ごとの前回送信日時（bookingId → templateId → ISO） */
type MailSendMap = Record<string, Record<string, string>>;

interface HistoryState {
  loading: boolean;
  available: boolean;
  items: ConsultHistoryItem[];
  error?: string;
}

/** スプレッドシート同期の最後の実行結果（/api/admin/consult が返す） */
interface SheetSyncRun {
  ran_at: string;
  ok: boolean;
  triggered_by: string | null;
  fetched: number | null;
  created: number | null;
  updated: number | null;
  unchanged: number | null;
  error_count: number | null;
  message: string | null;
  reason: string | null;
}

type FilterKey = 'all' | 'confirmed' | 'clicked' | 'unbooked' | 'candidate' | 'due';

/** JST の「M/D H:mm」。ISO でなければ空 */
function formatSyncAt(iso: string | null | undefined): string {
  if (!iso) return '';
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return '';
  const d = new Date(ms + 9 * 60 * 60 * 1000);
  const hh = d.getUTCHours();
  const mm = String(d.getUTCMinutes()).padStart(2, '0');
  return `${d.getUTCMonth() + 1}/${d.getUTCDate()} ${hh}:${mm}`;
}

/** 同期結果の1行要約（例: 更新3件・新規1件） */
function summarizeRun(run: SheetSyncRun | null): string {
  if (!run) return '';
  if (!run.ok) return run.message || '同期に失敗しました';
  const parts: string[] = [];
  if (run.created) parts.push(`新規${run.created}件`);
  if (run.updated) parts.push(`更新${run.updated}件`);
  if (!run.created && !run.updated) parts.push('変更なし');
  if (run.error_count) parts.push(`エラー${run.error_count}件`);
  return parts.join('・');
}

const APPOINTMENT_STATUSES = ['予約済', '実施', 'キャンセル', '変更'] as const;

const CONTRACT_STATUSES = ['成約', '失注', '保留'] as const;
const CONTRACT_TYPES = ['スポット', 'フル', 'ENT'] as const;
const EVENT_TAGS = ['説明会', 'セミナー', '交流会'] as const;
const EVENT_TAG_SHORT: Record<string, string> = {
  説明会: '説明',
  セミナー: 'セミ',
  交流会: '交流',
};
const MAX_CONTACT_NOTE = 2000;

const MAIL_GROUPS: ConsultMailTemplateGroup[] = ['案内', 'リマインド', 'フォロー'];

function tagsOf(b: ConsultBooking): string[] {
  return Array.isArray(b.event_tags) ? b.event_tags : [];
}

const MAX_CONTRACT_AMOUNT = 100_000_000;

function formatYenShort(yen: number | null | undefined): string {
  if (yen === null || yen === undefined || !Number.isFinite(yen)) return '';
  if (yen >= 100_000_000) {
    const oku = yen / 100_000_000;
    return `${Math.round(oku * 10) / 10}億円`;
  }
  if (yen >= 10_000) {
    const man = yen / 10_000;
    return `${Math.round(man * 10) / 10}万円`;
  }
  return `${yen.toLocaleString('ja-JP')}円`;
}

function contractCell(b: ConsultBooking): { text: string; color: string; sub: string } {
  const status = (b.contract_status ?? '').trim();
  if (status === '成約') {
    const parts = ['成約'];
    if (b.contract_type) parts.push(b.contract_type);
    const amount =
      b.contract_amount === null || b.contract_amount === undefined
        ? ''
        : formatYenShort(Number(b.contract_amount));
    return {
      text: amount ? `${parts.join('・')} ${amount}` : parts.join('・'),
      color: '#1B5E20',
      sub: b.contracted_at ? `${b.contracted_at}` : '成約日 未入力',
    };
  }
  if (status === '失注') return { text: '失注', color: '#B71C1C', sub: '' };
  if (status === '保留') return { text: '保留', color: '#B26A00', sub: '' };
  return { text: '—', color: '#999', sub: '' };
}

const thStyle: React.CSSProperties = {
  padding: '10px 10px',
  fontSize: 11,
  color: '#6b6455',
  textAlign: 'left',
  whiteSpace: 'nowrap',
  borderBottom: '1px solid #e8e2d2',
  fontWeight: 700,
};
const tdStyle: React.CSSProperties = {
  padding: '10px 10px',
  fontSize: 13,
  verticalAlign: 'top',
  borderBottom: '1px solid #f1eee6',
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

/** 一覧の列用に日付だけ（M/D）を出す。年は今年でなければ付ける */
function formatDateShort(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const parts = new Intl.DateTimeFormat('ja-JP', {
    timeZone: 'Asia/Tokyo',
    month: 'numeric',
    day: 'numeric',
    weekday: 'short',
  }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  return `${get('month')}/${get('day')}(${get('weekday')})`;
}

/** 時刻だけ（HH:mm）を出す（列に日付を2回書かないため） */
function formatTimeJst(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('ja-JP', {
    timeZone: 'Asia/Tokyo',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function matchLabel(method: string | null | undefined): { text: string; color: string } {
  if (method === 'email_exact' || method === 'email_normalized') {
    return { text: '一致', color: '#2E7D32' };
  }
  if (method === 'time_window') return { text: '候補', color: '#B26A00' };
  return { text: 'なし', color: '#999' };
}

function stateLabel(state: string | null | undefined): { text: string; color: string } {
  if (state === 'cancelled') return { text: 'キャンセル', color: '#B71C1C' };
  if (state === 'tentative') return { text: '仮', color: '#B26A00' };
  if (state === 'confirmed') return { text: '確定', color: '#2E7D32' };
  return { text: '—', color: '#999' };
}

function hasAppointment(b: ConsultBooking): boolean {
  return Boolean(b.appointment_start_at) && b.appointment_state !== 'cancelled';
}

/**
 * 長文を3行で切って「もっと見る」で開く（2026-12-07 追加・依頼の②）。
 * 🔴 省略は CSS の line-clamp で行う（文字数で切ると改行や全角で崩れる）。
 *    全文に開いたときは高さの上限を外す。
 */
function LongText({ value }: { value: string | null }) {
  const [open, setOpen] = useState(false);
  const text = (value ?? '').trim();
  if (!text) return <span style={{ color: '#999' }}>—</span>;
  const long = text.length > 60 || text.split('\n').length > 3;
  return (
    <>
      <div className={open ? styles.fullText : styles.clamp3} title={open ? undefined : text}>
        {text}
      </div>
      {long && (
        <button type="button" className={styles.moreBtn} onClick={() => setOpen((v) => !v)}>
          {open ? '閉じる' : 'もっと見る'}
        </button>
      )}
    </>
  );
}

/* ------------------------------------------------------------------ */
/* 履歴パネル                                                          */
/* ------------------------------------------------------------------ */

/** 履歴テーブルが空のときに、今のデータから分かる流れを出す（記録開始前の行のため） */
function deriveHistory(b: ConsultBooking): ConsultHistoryItem[] {
  const s = stageDates(b);
  const items: ConsultHistoryItem[] = [];
  const push = (kind: string, title: string, at: string | null, detail?: string | null) => {
    if (!at) return;
    items.push({
      id: `derived-${kind}`,
      booking_id: b.id,
      kind,
      title,
      detail: detail ?? null,
      from_value: null,
      to_value: null,
      actor: 'データから表示',
      occurred_at: at,
    });
  };
  push('application', '申込を受け付けた', s.appliedAt, b.source ? sourceLabel(b.source) : null);
  push(
    'appointment',
    s.bookedSource === 'click' ? '「予約しました」を押した（サイト）' : 'カレンダーに予約が入った',
    s.bookedAt,
    s.bookedSource === 'click' ? '予約クリック（実予約は未確認）' : matchLabel(b.match_method).text
  );
  push('implemented', '相談を実施した', s.implementedAt);
  push(
    'contract',
    b.contract_status === '成約' ? '成約した' : b.contract_status === '失注' ? '失注した' : '保留にした',
    b.contract_status ? `${b.contracted_at ?? ''}T12:00:00+09:00` : null,
    [b.contract_type, formatYenShort(Number(b.contract_amount ?? 0))].filter(Boolean).join(' / ') || null
  );
  return sortHistory(items);
}

function HistoryPanel({
  booking,
  state,
  tagsAvailable,
  savingTag,
  onToggleTag,
  onReload,
  onClose,
}: {
  booking: ConsultBooking;
  state: HistoryState | undefined;
  tagsAvailable: boolean;
  savingTag: string | null;
  onToggleTag: (tag: string) => void;
  onReload: () => void;
  onClose: () => void;
}) {
  const stage = currentStage(booking);
  const items = state?.items?.length ? sortHistory(state.items) : deriveHistory(booking);
  const derived = !state?.items?.length;
  const fmtRow = (label: string, at: string | null) => (
    <div style={{ fontSize: 12, color: at ? '#1c1f26' : '#999' }}>
      <span style={{ display: 'inline-block', minWidth: 42, color: '#8a8474', fontSize: 11 }}>
        {label}
      </span>
      {at ? formatJst(at) : '—'}
    </div>
  );

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
        <strong style={{ fontSize: 14, color: '#1A2332' }}>{booking.name} さんの履歴</strong>
        <span className={styles.badge} style={{ color: stage.color, background: stage.background }}>
          {stage.label}
        </span>
        <span style={{ fontSize: 11, color: '#888' }}>
          申込から成約までの流れを、古い順に出しています。
        </span>
        <span style={{ display: 'inline-flex', gap: 6, alignItems: 'center', marginLeft: 'auto' }}>
          <span style={{ fontSize: 10, color: '#8a8474' }}>参加</span>
          <EventTagButtons
            booking={booking}
            available={tagsAvailable}
            savingKey={savingTag}
            onToggle={onToggleTag}
          />
        </span>
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))',
          gap: 4,
          marginBottom: 12,
          padding: '8px 10px',
          background: '#FBFAF6',
          border: '1px solid #eee7d8',
          borderRadius: 8,
        }}
      >
        {fmtRow('申込', stageDates(booking).appliedAt)}
        {fmtRow('予約', stageDates(booking).bookedAt)}
        {fmtRow('実施', stageDates(booking).implementedAt)}
        {fmtRow('成約', stageDates(booking).contractedAt)}
      </div>

      <details style={{ marginBottom: 12 }}>
        <summary style={{ fontSize: 12, color: '#1A4E7A', cursor: 'pointer' }}>相談内容（全文）</summary>
        <div style={{ marginTop: 6, padding: '8px 10px', background: '#fff', border: '1px solid #eee', borderRadius: 6 }}>
          <div style={{ fontSize: 10, color: '#8a8474' }}>アイディア・企画</div>
          <div className={styles.fullText}>{booking.idea?.trim() || '—'}</div>
          <div style={{ fontSize: 10, color: '#8a8474', marginTop: 8 }}>その他</div>
          <div className={styles.fullText}>{booking.other?.trim() || '—'}</div>
          {booking.contact_note && (
            <>
              <div style={{ fontSize: 10, color: '#8a8474', marginTop: 8 }}>連絡メモ</div>
              <div className={styles.fullText}>{booking.contact_note}</div>
            </>
          )}
        </div>
      </details>

      {state?.loading && <div style={{ fontSize: 12, color: '#888' }}>履歴を読み込み中…</div>}

      {!state?.loading && items.length === 0 && (
        <div style={{ fontSize: 12, color: '#888' }}>まだ履歴がありません。</div>
      )}

      {items.length > 0 && (
        <ol style={{ listStyle: 'none', margin: 0, padding: 0 }}>
          {items.map((it, i) => {
            const meta = historyKindMeta(it.kind);
            return (
              <li key={it.id} style={{ display: 'flex', gap: 10, paddingBottom: i === items.length - 1 ? 0 : 12 }}>
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', width: 14 }}>
                  <span
                    style={{
                      width: 10,
                      height: 10,
                      borderRadius: 999,
                      background: meta.dot,
                      marginTop: 4,
                      flex: '0 0 auto',
                    }}
                  />
                  {i !== items.length - 1 && (
                    <span style={{ flex: '1 1 auto', width: 2, background: '#eee7d8', marginTop: 2 }} />
                  )}
                </div>
                <div style={{ flex: '1 1 auto', minWidth: 0 }}>
                  <div style={{ fontSize: 11, color: '#8a8474' }}>{formatJst(it.occurred_at)}</div>
                  <div style={{ fontSize: 13, color: '#1c1f26', fontWeight: 600 }}>
                    <span
                      style={{
                        display: 'inline-block',
                        fontSize: 10,
                        color: meta.color,
                        border: '1px solid currentColor',
                        borderRadius: 4,
                        padding: '0 4px',
                        marginRight: 6,
                        verticalAlign: 'middle',
                        fontWeight: 700,
                      }}
                    >
                      {meta.label}
                    </span>
                    {it.title}
                  </div>
                  {(it.from_value || it.to_value) && (
                    <div style={{ fontSize: 12, color: '#555', marginTop: 2 }}>
                      {it.from_value ?? '—'} → <strong>{it.to_value ?? '—'}</strong>
                    </div>
                  )}
                  {it.detail && (
                    <div style={{ fontSize: 12, color: '#666', marginTop: 2, whiteSpace: 'pre-wrap' }}>
                      {it.detail}
                    </div>
                  )}
                  {it.actor && <div style={{ fontSize: 10, color: '#aaa', marginTop: 2 }}>{it.actor}</div>}
                </div>
              </li>
            );
          })}
        </ol>
      )}

      {derived && (
        <p style={{ fontSize: 11, color: '#888', marginTop: 10, lineHeight: 1.7 }}>
          {state && state.available === false
            ? '変更履歴の保存先がまだDBにありません（上の案内のSQLを1回実行すると、以降の変更が残ります）。いまは今のデータから分かる範囲を出しています。'
            : '変更の記録はまだありません。いまは今のデータから分かる範囲を出しています。'}
        </p>
      )}

      <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
        <button
          type="button"
          onClick={onReload}
          style={{
            padding: '6px 12px',
            borderRadius: 6,
            border: '1px solid #ddd',
            background: '#fff',
            color: '#666',
            fontSize: 12,
            cursor: 'pointer',
          }}
        >
          再読み込み
        </button>
        <button
          type="button"
          onClick={onClose}
          style={{
            padding: '6px 12px',
            borderRadius: 6,
            border: '1px solid #ddd',
            background: '#fff',
            color: '#666',
            fontSize: 12,
            cursor: 'pointer',
          }}
        >
          閉じる
        </button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* 成約の入力欄                                                        */
/* ------------------------------------------------------------------ */

function ContractForm({
  booking,
  disabled,
  onSaved,
  onClose,
}: {
  booking: ConsultBooking;
  disabled: boolean;
  onSaved: (patch: Partial<ConsultBooking>) => void;
  onClose: () => void;
}) {
  const [status, setStatus] = useState<string>(booking.contract_status ?? '');
  const [type, setType] = useState<string>(booking.contract_type ?? '');
  const [amount, setAmount] = useState<string>(
    booking.contract_amount === null || booking.contract_amount === undefined
      ? ''
      : String(booking.contract_amount)
  );
  const [date, setDate] = useState<string>(booking.contracted_at ?? '');
  const [note, setNote] = useState<string>(booking.contract_note ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState('');

  const isWon = status === '成約';

  const save = async () => {
    setError('');
    setSaved('');
    const amountText = amount.replace(/[,\s]/g, '');
    if (isWon && amountText !== '') {
      const n = Number(amountText);
      if (!Number.isInteger(n) || n < 0 || n > MAX_CONTRACT_AMOUNT) {
        setError('成約金額は 0〜100,000,000 円の整数で入力してください');
        return;
      }
    }
    setSaving(true);
    try {
      const res = await fetch(`/api/admin/consult-bookings/${booking.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contract_status: status || null,
          contract_type: isWon && type ? type : null,
          contract_amount: isWon && amountText !== '' ? Number(amountText) : null,
          contracted_at: date || null,
          contract_note: note.trim() ? note : null,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        booking?: Partial<ConsultBooking>;
        error?: string;
      };
      if (!res.ok || !json.ok) {
        setError(json.error || '成約を保存できませんでした');
        return;
      }
      onSaved({
        contract_status: json.booking?.contract_status ?? (status || null),
        contract_type: json.booking?.contract_type ?? (isWon && type ? type : null),
        contract_amount:
          json.booking?.contract_amount ??
          (isWon && amountText !== '' ? Number(amountText) : null),
        contracted_at: json.booking?.contracted_at ?? (date || null),
        contract_note: json.booking?.contract_note ?? (note.trim() ? note : null),
      });
      setSaved('保存しました');
    } catch {
      setError('成約を保存できませんでした（通信エラー）');
    } finally {
      setSaving(false);
    }
  };

  const labelStyle: React.CSSProperties = { fontSize: 11, color: '#666', marginBottom: 3, display: 'block' };
  const fieldStyle: React.CSSProperties = {
    padding: '6px 8px',
    borderRadius: 4,
    border: '1px solid #ddd',
    background: disabled ? '#f5f5f5' : '#fff',
    fontSize: 12,
    width: '100%',
  };

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
        <strong style={{ fontSize: 13, color: '#1A2332' }}>{booking.name} さんの成約</strong>
        <span style={{ fontSize: 11, color: '#888' }}>
          相談のあとどうなったかを記録します。失注・保留のときは金額と種別は保存されません。
        </span>
      </div>
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'flex-end', maxWidth: 820 }}>
        <div style={{ flex: '0 0 120px', width: 120 }}>
          <label style={labelStyle}>結果</label>
          <select
            value={status}
            disabled={disabled || saving}
            onChange={(e) => {
              setStatus(e.target.value);
              setSaved('');
            }}
            style={fieldStyle}
          >
            <option value="">未入力</option>
            {CONTRACT_STATUSES.map((v) => (
              <option key={v} value={v}>
                {v}
              </option>
            ))}
          </select>
        </div>
        <div style={{ flex: '0 0 120px', width: 120 }}>
          <label style={labelStyle}>種別</label>
          <select
            value={type}
            disabled={disabled || saving || !isWon}
            onChange={(e) => {
              setType(e.target.value);
              setSaved('');
            }}
            style={fieldStyle}
          >
            <option value="">未選択</option>
            {CONTRACT_TYPES.map((v) => (
              <option key={v} value={v}>
                {v}
              </option>
            ))}
          </select>
        </div>
        <div style={{ flex: '0 0 150px', width: 150 }}>
          <label style={labelStyle}>成約金額（円・税込）</label>
          <input
            type="text"
            inputMode="numeric"
            value={amount}
            disabled={disabled || saving || !isWon}
            placeholder="1200000"
            onChange={(e) => {
              setAmount(e.target.value);
              setSaved('');
            }}
            style={fieldStyle}
          />
          <span style={{ fontSize: 10, color: '#888' }}>
            {isWon &&
            amount.replace(/[,\s]/g, '') !== '' &&
            !Number.isNaN(Number(amount.replace(/[,\s]/g, '')))
              ? formatYenShort(Number(amount.replace(/[,\s]/g, '')))
              : '例: 1200000 → 120万円'}
          </span>
        </div>
        <div style={{ flex: '0 0 150px', width: 150 }}>
          <label style={labelStyle}>成約日（失注日）</label>
          <input
            type="date"
            value={date}
            disabled={disabled || saving}
            onChange={(e) => {
              setDate(e.target.value);
              setSaved('');
            }}
            style={fieldStyle}
          />
        </div>
        <div style={{ flex: '1 1 200px', minWidth: 180 }}>
          <label style={labelStyle}>メモ（任意・失注理由など）</label>
          <input
            type="text"
            value={note}
            maxLength={2000}
            disabled={disabled || saving}
            placeholder="例: 時期を改めて検討"
            onChange={(e) => {
              setNote(e.target.value);
              setSaved('');
            }}
            style={fieldStyle}
          />
        </div>
        <div style={{ flex: '0 0 auto', display: 'flex', gap: 6, alignItems: 'center' }}>
          <button
            onClick={() => void save()}
            disabled={disabled || saving}
            style={{
              padding: '7px 16px',
              borderRadius: 6,
              border: 'none',
              background: disabled ? '#ccc' : '#1A2332',
              color: '#fff',
              fontSize: 12,
              fontWeight: 700,
              cursor: disabled || saving ? 'not-allowed' : 'pointer',
            }}
          >
            {saving ? '保存中…' : '保存'}
          </button>
          <button
            onClick={onClose}
            disabled={saving}
            style={{
              padding: '7px 12px',
              borderRadius: 6,
              border: '1px solid #ddd',
              background: '#fff',
              color: '#666',
              fontSize: 12,
              cursor: saving ? 'not-allowed' : 'pointer',
            }}
          >
            閉じる
          </button>
        </div>
      </div>
      {error && <div style={{ fontSize: 11, color: '#B71C1C', marginTop: 6 }}>{error}</div>}
      {saved && <div style={{ fontSize: 11, color: '#1B5E20', marginTop: 6 }}>{saved}</div>}
      {disabled && (
        <div style={{ fontSize: 11, color: '#795548', marginTop: 6 }}>
          記録欄がDBにないため保存できません（上の案内のSQLを1回実行してください）。
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* メール送信                                                          */
/* ------------------------------------------------------------------ */

function MailForm({
  booking,
  disabled,
  logAvailable,
  lastSends,
  tagsAvailable,
  savingTag,
  onToggleTag,
  onPatch,
  onSent,
  onClose,
}: {
  booking: ConsultBooking;
  disabled: boolean;
  /** 送信ログ（email_logs）が読めるか。読めなくても送信はできる */
  logAvailable: boolean;
  lastSends: Record<string, string> | undefined;
  tagsAvailable: boolean;
  savingTag: string | null;
  onToggleTag: (tag: string) => void;
  onPatch: (patch: Partial<ConsultBooking>) => void;
  onSent: (templateId: ConsultMailTemplateId, sentAt: string) => void;
  onClose: () => void;
}) {
  const appt = hasAppointment(booking) ? booking.appointment_start_at ?? null : null;
  const suggested = nextAction(booking).template;
  const [templateId, setTemplateId] = useState<ConsultMailTemplateId>(
    suggested && isConsultMailTemplateAllowed(suggested, Boolean(appt)) ? suggested : 'schedule'
  );
  const [extraNote, setExtraNote] = useState('');
  const [note, setNote] = useState(booking.contact_note ?? '');
  const [savingNote, setSavingNote] = useState(false);
  const [noteMessage, setNoteMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<{
    sentTo: string;
    lastContactedAt: string | null;
    templateId: ConsultMailTemplateId;
    sentAt: string;
  } | null>(null);

  const meta = consultMailTemplateMeta(templateId);
  const content = useMemo(
    () => buildConsultMail(templateId, { name: booking.name, extraNote, appointment: { startAt: appt } }),
    [templateId, booking.name, extraNote, appt]
  );

  const prevSentAt = lastSends?.[templateId] ?? null;
  const recent =
    prevSentAt !== null && Date.now() - new Date(prevSentAt).getTime() < 24 * 60 * 60 * 1000;

  const send = async () => {
    setError('');
    setResult(null);
    setSending(true);
    try {
      const res = await fetch(`/api/admin/consult-bookings/${booking.id}/email`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ templateId, extraNote: extraNote.trim() ? extraNote : null }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        sentTo?: string;
        lastContactedAt?: string | null;
        error?: string;
      };
      if (!res.ok || !json.ok) {
        setError(json.error || 'メールを送信できませんでした');
        return;
      }
      const sentTo = json.sentTo || booking.email;
      const lastContactedAt = json.lastContactedAt ?? null;
      const sentAt = lastContactedAt ?? new Date().toISOString();
      setResult({ sentTo, lastContactedAt, templateId, sentAt });
      onPatch({ last_contacted_at: lastContactedAt ?? booking.last_contacted_at ?? null });
      onSent(templateId, sentAt);
    } catch {
      setError('メールを送信できませんでした（通信エラー）');
    } finally {
      setSending(false);
    }
  };

  const saveNote = async () => {
    setNoteMessage('');
    if (note.length > MAX_CONTACT_NOTE) {
      setError(`連絡メモは${MAX_CONTACT_NOTE}文字までにしてください`);
      return;
    }
    setSavingNote(true);
    try {
      const res = await fetch(`/api/admin/consult-bookings/${booking.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contact_note: note.trim() ? note : null }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        booking?: Partial<ConsultBooking>;
        error?: string;
      };
      if (!res.ok || !json.ok) {
        setError(json.error || '連絡メモを保存できませんでした');
        return;
      }
      onPatch({ contact_note: json.booking?.contact_note ?? (note.trim() ? note : null) });
      setNoteMessage('保存しました');
    } catch {
      setError('連絡メモを保存できませんでした（通信エラー）');
    } finally {
      setSavingNote(false);
    }
  };

  const labelStyle: React.CSSProperties = { fontSize: 11, color: '#666', marginBottom: 4, display: 'block' };
  const boxStyle: React.CSSProperties = {
    background: '#fff',
    border: '1px solid #e5e5e5',
    borderRadius: 8,
    padding: 12,
  };

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
        <strong style={{ fontSize: 13, color: '#1A2332' }}>{booking.name} さんにメールを送る</strong>
        <span style={{ fontSize: 11, color: '#888' }}>
          文面を選ぶと下にプレビューが出ます。内容を確かめてから送信してください。
        </span>
      </div>

      {/* 0) 参加記録（どの会に参加したか。送る文面を選ぶときの手がかり） */}
      <div
        style={{
          display: 'flex',
          gap: 8,
          alignItems: 'center',
          flexWrap: 'wrap',
          marginBottom: 10,
          padding: '6px 10px',
          background: '#fff',
          border: '1px solid #eee7d8',
          borderRadius: 6,
        }}
      >
        <span style={{ fontSize: 11, color: '#6b6455' }}>参加記録:</span>
        <EventTagButtons
          booking={booking}
          available={tagsAvailable}
          savingKey={savingTag}
          onToggle={onToggleTag}
        />
        <span style={{ fontSize: 10, color: '#8a8474' }}>
          {tagsAvailable ? '押すと記録・もう一度押すと解除（履歴にも残ります）' : 'SQLを実行すると使えます'}
        </span>
      </div>

      {/* 1) テンプレートを選ぶ（案内／リマインド／フォロー） */}
      {MAIL_GROUPS.map((group) => {
        const items = CONSULT_MAIL_TEMPLATES.filter((t) => t.group === group);
        if (items.length === 0) return null;
        return (
          <div key={group} style={{ marginBottom: 8 }}>
            <div style={{ fontSize: 10, color: '#8a8474', fontWeight: 700, marginBottom: 4 }}>{group}</div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {items.map((t) => {
                const active = templateId === t.id;
                const allowed = isConsultMailTemplateAllowed(t.id, Boolean(appt));
                const prev = lastSends?.[t.id];
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      if (!allowed) return;
                      setTemplateId(t.id);
                      setResult(null);
                      setError('');
                    }}
                    disabled={disabled || sending || !allowed}
                    title={allowed ? t.description : t.needsAppointment ? 'カレンダーの予約が入っていないため使えません' : '予約が入っているため使えません'}
                    style={{
                      textAlign: 'left',
                      padding: '6px 10px',
                      borderRadius: 6,
                      border: '1px solid ' + (active ? '#1A2332' : '#ddd'),
                      background: active ? '#1A2332' : '#fff',
                      color: active ? '#fff' : !allowed ? '#bbb' : '#333',
                      fontSize: 11,
                      fontWeight: active ? 700 : 400,
                      cursor: disabled || sending || !allowed ? 'not-allowed' : 'pointer',
                      opacity: allowed ? 1 : 0.6,
                    }}
                  >
                    {t.label}
                    {prev && (
                      <span
                        style={{
                          display: 'block',
                          fontSize: 9,
                          fontWeight: 400,
                          color: active ? '#cfd8e3' : '#8a8474',
                          marginTop: 1,
                        }}
                      >
                        前回 {formatJst(prev)}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}
      <p style={{ fontSize: 11, color: '#666', margin: '2px 0 10px' }}>{meta.description}</p>

      {/* 2) 追記（任意） */}
      <div style={{ marginBottom: 10 }}>
        <label style={labelStyle}>追記（任意・差し込みたい一文があれば）</label>
        <textarea
          value={extraNote}
          disabled={disabled || sending}
          maxLength={2000}
          rows={2}
          placeholder="例: 12月10日（木）の回はいかがでしょうか。"
          onChange={(e) => {
            setExtraNote(e.target.value);
            setResult(null);
          }}
          style={{
            width: '100%',
            padding: '6px 8px',
            borderRadius: 4,
            border: '1px solid #ddd',
            fontSize: 12,
            fontFamily: 'inherit',
            resize: 'vertical',
          }}
        />
      </div>

      {/* 3) プレビュー（宛先・件名・本文） */}
      <div style={boxStyle}>
        <div style={{ fontSize: 12, marginBottom: 6 }}>
          <strong>宛先：</strong>
          {booking.email}
        </div>
        <div style={{ fontSize: 12, marginBottom: 8 }}>
          <strong>件名：</strong>
          {content.subject}
        </div>
        <label style={labelStyle}>本文</label>
        <pre
          style={{
            margin: 0,
            padding: 12,
            background: '#FAFAFA',
            border: '1px solid #eee',
            borderRadius: 6,
            fontSize: 12,
            lineHeight: 1.7,
            whiteSpace: 'pre-wrap',
            wordBreak: 'break-word',
            maxHeight: 260,
            overflowY: 'auto',
            fontFamily: 'inherit',
            color: '#333',
          }}
        >
          {content.text}
        </pre>
      </div>

      {!logAvailable && (
        <div
          style={{
            marginTop: 8,
            padding: '8px 10px',
            background: '#FFF8E1',
            border: '1px solid #FFE082',
            borderRadius: 6,
            fontSize: 11,
            color: '#795548',
            lineHeight: 1.7,
          }}
        >
          送信ログの欄がまだDBにないため、「前回の送信日時」と履歴への記録は出ません（メールの送信はできます）。
          上の案内のSQLを1回実行すると有効になります。
        </div>
      )}

      {prevSentAt && (
        <div
          style={{
            marginTop: 8,
            padding: '8px 10px',
            background: recent ? '#FDECEA' : '#F3F5F9',
            border: '1px solid ' + (recent ? '#F5C6C6' : '#DDE3EC'),
            borderRadius: 6,
            fontSize: 11,
            color: recent ? '#B71C1C' : '#4A5568',
            lineHeight: 1.7,
          }}
        >
          この種別（{meta.label}）は <strong>{formatJst(prevSentAt)}</strong> に送っています。
          {recent
            ? ' 24時間以内の再送です。二重送信にならないか、本文をご確認ください。'
            : ' 二重送信しないよう、必要かどうかをご確認ください。'}
        </div>
      )}

      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginTop: 10 }}>
        <button
          type="button"
          onClick={() => void send()}
          disabled={disabled || sending}
          style={{
            padding: '8px 18px',
            borderRadius: 6,
            border: 'none',
            background: disabled ? '#ccc' : recent ? '#B26A00' : '#E60012',
            color: '#fff',
            fontSize: 12,
            fontWeight: 700,
            cursor: disabled || sending ? 'not-allowed' : 'pointer',
          }}
        >
          {sending ? '送信中…' : recent ? '確認して送信（再送）' : 'この内容で送信'}
        </button>
        <button
          type="button"
          onClick={onClose}
          disabled={sending}
          style={{
            padding: '8px 12px',
            borderRadius: 6,
            border: '1px solid #ddd',
            background: '#fff',
            color: '#666',
            fontSize: 12,
            cursor: sending ? 'not-allowed' : 'pointer',
          }}
        >
          閉じる
        </button>
        <span style={{ fontSize: 11, color: '#888' }}>
          送信はこのボタンを押したときだけです（読み込みでは送りません）。
        </span>
      </div>

      {error && <div style={{ fontSize: 12, color: '#B71C1C', marginTop: 8 }}>{error}</div>}
      {result && (
        <div
          style={{
            marginTop: 10,
            padding: 10,
            background: '#E8F5E9',
            border: '1px solid #A5D6A7',
            borderRadius: 6,
            fontSize: 12,
            color: '#1B5E20',
          }}
        >
          <strong>
            送信しました（{result.sentTo}・{consultMailTemplateMeta(result.templateId).label}）
          </strong>
          <div style={{ fontSize: 11, color: '#2E7D32', marginTop: 2 }}>
            {result.lastContactedAt
              ? `最終連絡：${formatJst(result.lastContactedAt)}／この人の履歴にも残しました`
              : '送信は完了しました（最終連絡日時はSQL実行後に記録されます）'}
          </div>
        </div>
      )}

      {/* 4) 連絡メモ（メールを送らなくても保存できる） */}
      <div style={{ marginTop: 14, paddingTop: 12, borderTop: '1px solid #eee' }}>
        <label style={labelStyle}>連絡メモ（任意・2000文字まで）</label>
        <textarea
          value={note}
          disabled={!tagsAvailable || savingNote}
          maxLength={MAX_CONTACT_NOTE}
          rows={2}
          placeholder="例: 12/9に電話。返信待ち。"
          onChange={(e) => {
            setNote(e.target.value);
            setNoteMessage('');
          }}
          style={{
            width: '100%',
            padding: '6px 8px',
            borderRadius: 4,
            border: '1px solid #ddd',
            fontSize: 12,
            fontFamily: 'inherit',
            resize: 'vertical',
          }}
        />
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 6 }}>
          <button
            type="button"
            onClick={() => void saveNote()}
            disabled={!tagsAvailable || savingNote}
            style={{
              padding: '6px 14px',
              borderRadius: 6,
              border: '1px solid #C9D2DD',
              background: '#fff',
              color: '#1A4E7A',
              fontSize: 12,
              cursor: disabled || savingNote ? 'not-allowed' : 'pointer',
            }}
          >
            {savingNote ? '保存中…' : tagsAvailable ? 'メモを保存' : 'メモはSQL実行後'}
          </button>
          {noteMessage && <span style={{ fontSize: 11, color: '#1B5E20' }}>{noteMessage}</span>}
        </div>
      </div>

      {!tagsAvailable && (
        <div style={{ fontSize: 11, color: '#795548', marginTop: 8 }}>
          参加区分・連絡メモの欄がDBにないため、この2つだけ使えません（メール送信は使えます）。
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* 一覧                                                                */
/* ------------------------------------------------------------------ */

/** 予約状態のセレクト（一覧の予約列・スマホのカードで共用） */
function AppointmentSelect({
  booking,
  saving,
  onChange,
}: {
  booking: ConsultBooking;
  saving: boolean;
  onChange: (next: string) => void;
}) {
  return (
    <select
      value={booking.appointment_status ?? ''}
      disabled={saving}
      onChange={(e) => onChange(e.target.value)}
      style={{
        marginTop: 4,
        padding: '3px 4px',
        borderRadius: 4,
        border: '1px solid #ddd',
        background: '#fff',
        fontSize: 11,
        maxWidth: 96,
      }}
      title="予約の状態を手で更新します（カレンダーの日時は変わりません）"
    >
      <option value="">状態: 未設定</option>
      {APPOINTMENT_STATUSES.map((s) => (
        <option key={s} value={s}>
          {s}
        </option>
      ))}
    </select>
  );
}

/** 参加区分のボタン（共用） */
function EventTagButtons({
  booking,
  available,
  savingKey,
  onToggle,
}: {
  booking: ConsultBooking;
  available: boolean;
  savingKey: string | null;
  onToggle: (tag: string) => void;
}) {
  return (
    <div style={{ display: 'flex', gap: 3, flexWrap: 'wrap' }}>
      {EVENT_TAGS.map((tag) => {
        const active = tagsOf(booking).includes(tag);
        const busy = savingKey === `${booking.id}:${tag}`;
        return (
          <button
            key={tag}
            type="button"
            onClick={() => onToggle(tag)}
            disabled={!available || busy}
            title={active ? `${tag}参加を取り消す` : `${tag}参加を記録`}
            style={{
              padding: '2px 4px',
              borderRadius: 4,
              border: '1px solid ' + (active ? '#1A2332' : '#ddd'),
              background: active ? '#1A2332' : '#fff',
              color: active ? '#fff' : available ? '#666' : '#bbb',
              fontSize: 10,
              fontWeight: active ? 700 : 400,
              cursor: !available || busy ? 'not-allowed' : 'pointer',
              whiteSpace: 'nowrap',
            }}
          >
            {active ? '✓' : ''}
            {EVENT_TAG_SHORT[tag] ?? tag}
          </button>
        );
      })}
    </div>
  );
}

/** 一覧の1行に出す「今の状態」バッジ */
function StageBadge({ booking }: { booking: ConsultBooking }) {
  const stage = currentStage(booking);
  return (
    <span className={styles.badge} style={{ color: stage.color, background: stage.background }}>
      {stage.label}
    </span>
  );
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
  const [savingId, setSavingId] = useState<string | null>(null);
  const [rowErrors, setRowErrors] = useState<Record<string, string>>({});
  const [syncing, setSyncing] = useState(false);
  const [syncMessage, setSyncMessage] = useState('');
  const [syncError, setSyncError] = useState('');
  /** スプレッドシート同期（2026-12-12）: 鍵があるか（null＝まだ分からない）・最後の結果・実行中 */
  const [sheetConfigured, setSheetConfigured] = useState<boolean | null>(null);
  const [sheetSyncing, setSheetSyncing] = useState(false);
  const [sheetMessage, setSheetMessage] = useState('');
  const [sheetError, setSheetError] = useState('');
  const [lastSheetSync, setLastSheetSync] = useState<SheetSyncRun | null>(null);
  /** ランク列がDBにあるか（SQL未実行なら false） */
  const [rankAvailable, setRankAvailable] = useState(true);
  const [contractAvailable, setContractAvailable] = useState(true);
  const [openContractId, setOpenContractId] = useState<string | null>(null);
  const [contractMessages, setContractMessages] = useState<Record<string, string>>({});
  const [tagsAvailable, setTagsAvailable] = useState(true);
  const [savingTag, setSavingTag] = useState<string | null>(null);
  const [openMailId, setOpenMailId] = useState<string | null>(null);
  /** 種別ごとの前回送信日時（bookingId → templateId → ISO） */
  const [mailSends, setMailSends] = useState<MailSendMap>({});
  const [mailLogAvailable, setMailLogAvailable] = useState(true);
  /** 削除の確認待ち（1回目で確認、2回目で削除）・削除中の行 */
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  /** 履歴を開いている行と、その取得結果 */
  const [openHistoryId, setOpenHistoryId] = useState<string | null>(null);
  const [historyByBooking, setHistoryByBooking] = useState<Record<string, HistoryState>>({});
  /** 履歴テーブルがDBにあるか（一覧APIの確認で分かる） */
  const [historyAvailable, setHistoryAvailable] = useState<boolean | null>(null);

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
        contractAvailable?: boolean;
        tagsAvailable?: boolean;
        mailLogAvailable?: boolean;
        mailSends?: MailSendMap;
        historyAvailable?: boolean;
        sheetConfigured?: boolean;
        sheetSync?: SheetSyncRun | null;
        rankAvailable?: boolean;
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
        setContractAvailable(json.contractAvailable !== false);
        setTagsAvailable(json.tagsAvailable !== false);
        setMailLogAvailable(json.mailLogAvailable !== false);
        setMailSends(json.mailSends ?? {});
        setHistoryAvailable(json.historyAvailable !== false);
        setSheetConfigured(Boolean(json.sheetConfigured));
        setLastSheetSync(json.sheetSync ?? null);
        setRankAvailable(json.rankAvailable !== false);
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

  const loadHistory = useCallback(async (id: string) => {
    setHistoryByBooking((prev) => ({
      ...prev,
      [id]: { loading: true, available: prev[id]?.available ?? true, items: prev[id]?.items ?? [] },
    }));
    try {
      const res = await fetch(`/api/admin/consult-bookings/${id}`);
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        available?: boolean;
        items?: ConsultHistoryItem[];
        error?: string | null;
      };
      if (!res.ok || !json.ok) {
        setHistoryByBooking((prev) => ({
          ...prev,
          [id]: {
            loading: false,
            available: prev[id]?.available ?? true,
            items: prev[id]?.items ?? [],
            error: json.error ?? '履歴を取得できませんでした',
          },
        }));
        return;
      }
      setHistoryAvailable(json.available !== false);
      setHistoryByBooking((prev) => ({
        ...prev,
        [id]: { loading: false, available: json.available !== false, items: json.items ?? [] },
      }));
    } catch {
      setHistoryByBooking((prev) => ({
        ...prev,
        [id]: {
          loading: false,
          available: prev[id]?.available ?? true,
          items: prev[id]?.items ?? [],
          error: '履歴を取得できませんでした（通信エラー）',
        },
      }));
    }
  }, []);

  const updateStatus = async (id: string, next: string) => {
    setSavingId(id);
    setRowErrors((prev) => {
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
        setRowErrors((prev) => ({
          ...prev,
          [id]: json.error || '予約状態を更新できませんでした',
        }));
        return;
      }
      setBookings((prev) =>
        (prev ?? []).map((b) =>
          b.id === id
            ? {
                ...b,
                appointment_status: json.booking?.appointment_status ?? (next || null),
                implemented_at: json.booking?.implemented_at ?? b.implemented_at ?? null,
              }
            : b
        )
      );
      // 履歴を開いていたら取り直す（今の変更をすぐ反映する）
      if (openHistoryId === id) void loadHistory(id);
    } catch {
      setRowErrors((prev) => ({ ...prev, [id]: '予約状態を更新できませんでした（通信エラー）' }));
    } finally {
      setSavingId(null);
    }
  };

  /** 申込1件を削除する（画面では2回押しで確定） */
  const deleteBooking = async (id: string) => {
    setDeletingId(id);
    setRowErrors((prev) => {
      const copy = { ...prev };
      delete copy[id];
      return copy;
    });
    try {
      const res = await fetch(`/api/admin/consult-bookings/${id}`, { method: 'DELETE' });
      const json = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!res.ok || !json.ok) {
        setRowErrors((prev) => ({ ...prev, [id]: json.error || '削除できませんでした' }));
        return;
      }
      setBookings((prev) => (prev ?? []).filter((b) => b.id !== id));
      setConfirmDeleteId(null);
      if (openHistoryId === id) setOpenHistoryId(null);
    } catch {
      setRowErrors((prev) => ({ ...prev, [id]: '削除できませんでした（通信エラー）' }));
    } finally {
      setDeletingId(null);
    }
  };

  const toggleTag = async (booking: ConsultBooking, tag: string) => {
    const key = `${booking.id}:${tag}`;
    const current = tagsOf(booking);
    const next = current.includes(tag) ? current.filter((t) => t !== tag) : [...current, tag];
    setSavingTag(key);
    setRowErrors((prev) => {
      const copy = { ...prev };
      delete copy[booking.id];
      return copy;
    });
    try {
      const res = await fetch(`/api/admin/consult-bookings/${booking.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ event_tags: next }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        booking?: { event_tags?: string[] | null };
        error?: string;
      };
      if (!res.ok || !json.ok) {
        setRowErrors((prev) => ({ ...prev, [booking.id]: json.error || '参加を記録できませんでした' }));
        return;
      }
      setBookings((prev) =>
        (prev ?? []).map((b) =>
          b.id === booking.id ? { ...b, event_tags: json.booking?.event_tags ?? next } : b
        )
      );
      if (openHistoryId === booking.id) void loadHistory(booking.id);
    } catch {
      setRowErrors((prev) => ({ ...prev, [booking.id]: '参加を記録できませんでした（通信エラー）' }));
    } finally {
      setSavingTag(null);
    }
  };

  const onContractSaved = (id: string, patch: Partial<ConsultBooking>) => {
    setBookings((prev) => (prev ?? []).map((b) => (b.id === id ? { ...b, ...patch } : b)));
    setRowErrors((prev) => {
      const copy = { ...prev };
      delete copy[id];
      return copy;
    });
    setContractMessages((prev) => ({ ...prev, [id]: '成約を保存しました' }));
    setOpenContractId(null);
    if (openHistoryId === id) void loadHistory(id);
  };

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
        error?: string;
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

  /**
   * スプレッドシート「申込者」タブを今すぐ反映する（2026-12-12 t iku依頼）。
   * 🔴 実行してもアプリ側の申込は消えない（シートに無い行は触らない）。
   */
  const runSheetSync = async () => {
    setSheetSyncing(true);
    setSheetMessage('');
    setSheetError('');
    try {
      const res = await fetch('/api/admin/consult/sync', { method: 'POST' });
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        skipped?: string;
        fetched?: number;
        created?: number;
        updated?: number;
        unchanged?: number;
        errors?: { line: number; message: string }[];
        message?: string;
        reason?: string;
        ranAt?: string;
      };
      if (json.skipped === 'no_credentials') {
        setSheetError('Googleの鍵（GOOGLE_SA_JSON）が未設定のため、シートを読めません（設定待ち）');
      } else if (!res.ok && !json.message) {
        setSheetError('シートを読み込めませんでした');
      } else if (json.ok === false) {
        // シート未共有・Sheets API 無効はここに来る（設定で直る）
        setSheetError(json.message || 'シートを読み込めませんでした');
      } else {
        const parts: string[] = [];
        if (json.created) parts.push(`新規${json.created}件`);
        if (json.updated) parts.push(`更新${json.updated}件`);
        if (!json.created && !json.updated) parts.push('変更なし');
        if (json.unchanged) parts.push(`変更なし${json.unchanged}件`);
        if (json.errors?.length) parts.push(`エラー${json.errors.length}件`);
        setSheetMessage(`シート${json.fetched ?? 0}行を読み、${parts.join('・')}`);
        if (json.errors?.length) {
          setSheetError(
            json.errors
              .slice(0, 3)
              .map((e) => `${e.line}行目: ${e.message}`)
              .join(' / ')
          );
        }
        await load();
      }
    } catch {
      setSheetError('シートを読み込めませんでした（通信エラー）');
    } finally {
      setSheetSyncing(false);
    }
  };

  const rows = useMemo(() => bookings ?? [], [bookings]);

  const counts = useMemo(() => {
    const confirmed = rows.filter(hasAppointment).length;
    const clicked = rows.filter((b) => b.booked_at).length;
    const unbooked = rows.filter((b) => !b.booked_at && !hasAppointment(b)).length;
    const candidate = rows.filter((b) => b.match_method === 'time_window').length;
    return { confirmed, clicked, unbooked, candidate };
  }, [rows]);

  const openBooking = useMemo(
    () => rows.find((b) => b.id === openContractId) ?? null,
    [rows, openContractId]
  );
  const contractCardRef = useRef<HTMLDivElement | null>(null);
  const mailCardRef = useRef<HTMLDivElement | null>(null);
  const historyCardRef = useRef<HTMLDivElement | null>(null);

  const mailBooking = useMemo(() => rows.find((b) => b.id === openMailId) ?? null, [rows, openMailId]);
  const historyBooking = useMemo(
    () => rows.find((b) => b.id === openHistoryId) ?? null,
    [rows, openHistoryId]
  );

  const toggleMail = (id: string) => {
    const next = openMailId === id ? null : id;
    setOpenMailId(next);
    if (next) {
      setOpenContractId(null);
      setOpenHistoryId(null);
      window.setTimeout(() => {
        mailCardRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      }, 60);
    }
  };

  const toggleHistory = (id: string) => {
    const next = openHistoryId === id ? null : id;
    setOpenHistoryId(next);
    if (next) {
      setOpenMailId(null);
      setOpenContractId(null);
      if (!historyByBooking[id]) void loadHistory(id);
      else void loadHistory(id);
      window.setTimeout(() => {
        historyCardRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      }, 60);
    }
  };

  const onMailPatch = (id: string, patch: Partial<ConsultBooking>) => {
    setBookings((prev) => (prev ?? []).map((b) => (b.id === id ? { ...b, ...patch } : b)));
  };

  /** 送信後に「前回送信日時」を画面にも反映する */
  const onMailSent = (id: string, templateId: ConsultMailTemplateId, sentAt: string) => {
    setMailSends((prev) => ({
      ...prev,
      [id]: { ...(prev[id] ?? {}), [templateId]: sentAt },
    }));
  };

  const toggleContract = useCallback(
    (id: string) => {
      setContractMessages((prev) => {
        const copy = { ...prev };
        delete copy[id];
        return copy;
      });
      const next = openContractId === id ? null : id;
      setOpenContractId(next);
      if (next) {
        setOpenMailId(null);
        setOpenHistoryId(null);
        window.setTimeout(() => {
          contractCardRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' });
        }, 60);
      }
    },
    [openContractId]
  );

  /** 予約日が近い（前日・当日）人だけに絞る */
  const isDueSoon = (b: ConsultBooking): boolean => {
    if (!hasAppointment(b)) return false;
    const t = new Date(b.appointment_start_at as string).getTime();
    if (Number.isNaN(t)) return false;
    const diff = t - Date.now();
    return diff > -12 * 60 * 60 * 1000 && diff < 48 * 60 * 60 * 1000;
  };

  const shown = useMemo(() => {
    if (filter === 'confirmed') return rows.filter(hasAppointment);
    if (filter === 'clicked') return rows.filter((b) => b.booked_at);
    if (filter === 'unbooked') return rows.filter((b) => !b.booked_at && !hasAppointment(b));
    if (filter === 'candidate') return rows.filter((b) => b.match_method === 'time_window');
    if (filter === 'due') return rows.filter(isDueSoon);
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
          <h2 style={{ fontSize: 18, fontWeight: 700, marginBottom: 4 }}>相談（/consult）の申し込み</h2>
          <p style={{ fontSize: 13, color: '#666' }}>
            申込 → 予約 → 実施 → 成約 の流れを1行で追えます。<strong>カレンダーの実予約</strong>と
            <strong>「予約しました」のクリック</strong>は別の列・別の件数で出しています。
          </p>
          <p style={{ fontSize: 12, color: '#666', marginTop: 4 }}>
            {sheetConfigured === null
              ? 'スプレッドシート同期: 状態を取得できませんでした（「再読み込み」で再取得してください）。'
              : sheetConfigured === false
              ? 'スプレッドシート同期: 鍵（GOOGLE_SA_JSON）が未設定のため待機中です。'
              : lastSheetSync
                ? `スプレッドシート同期 — 最終同期: ${formatSyncAt(lastSheetSync.ran_at)}／${
                    lastSheetSync.ok
                      ? summarizeRun(lastSheetSync)
                      : `失敗：${lastSheetSync.message ?? '理由不明'}`
                  }（毎朝8:00に自動で実行）`
                : 'スプレッドシート同期 — まだ実行していません（毎朝8:00に自動で実行されます）'}
            {!rankAvailable && ' ※ランク列はDBにまだありません（SQL未実行）'}
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', minWidth: 0 }}>
          <select
            value={filter}
            onChange={(e) => setFilter(e.target.value as FilterKey)}
            style={{
              padding: '8px 10px',
              borderRadius: 6,
              border: '1px solid #ddd',
              background: '#fff',
              fontSize: 13,
              maxWidth: '100%',
            }}
          >
            <option value="all">すべて表示</option>
            <option value="due">前日・当日の予約（リマインド対象）</option>
            <option value="confirmed">予約確定だけ（カレンダー）</option>
            <option value="candidate">突合の候補あり</option>
            <option value="clicked">「予約しました」を押した人</option>
            <option value="unbooked">未予約だけ（フォロー対象）</option>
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
          {sheetConfigured === true && (
            <button
              onClick={runSheetSync}
              disabled={sheetSyncing}
              title="Googleスプレッドシートの「申込者」タブを今すぐ反映します"
              style={{
                padding: '8px 16px',
                borderRadius: 6,
                border: '1px solid #2E7D32',
                background: sheetSyncing ? '#f5f5f5' : '#fff',
                color: '#2E7D32',
                cursor: sheetSyncing ? 'not-allowed' : 'pointer',
                fontSize: 13,
              }}
            >
              {sheetSyncing ? '同期中…' : '今すぐ同期'}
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

      {sheetMessage && (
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
          スプレッドシートから取り込みました: {sheetMessage}
        </div>
      )}

      {sheetError && (
        <div
          style={{
            background: '#FFF8E1',
            border: '1px solid #FFE082',
            borderRadius: 8,
            padding: 12,
            marginBottom: 16,
            fontSize: 13,
            color: '#795548',
          }}
        >
          スプレッドシート同期: {sheetError}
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

      {(!contractAvailable || !tagsAvailable || historyAvailable === false || !mailLogAvailable) && (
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
          <strong>相談タブの新しい欄（履歴・成約・連絡・参加）がまだDBにありません。</strong>
          <br />
          Supabase の SQL Editor で
          <code style={{ background: '#fff', padding: '1px 6px', borderRadius: 4, margin: '0 4px' }}>
            migration-consult-history-mail-2026-12-07.sql
          </code>
          を1回実行すると、履歴の記録・成約・連絡メモ・参加区分・メールの送信ログが全部使えます
          （実行するまでは、使える欄だけで動きます）。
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
          設定が終わると、毎日1回（朝10時ごろ）自動で取得してこの一覧に反映します。すぐに見たいときは「今すぐ取得」で取り込めます（サイトの表示には影響ありません）。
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
              <div style={{ fontSize: 26, fontWeight: 700 }}>
                {rows.length}
                <span style={{ fontSize: 13, color: '#888', marginLeft: 4 }}>件</span>
              </div>
            </div>
            <div style={{ flex: '1 1 160px', background: '#f9f9f9', borderRadius: 8, padding: 16 }}>
              <div style={{ fontSize: 12, color: '#888' }}>予約確定（カレンダー）</div>
              <div style={{ fontSize: 26, fontWeight: 700, color: '#2E7D32' }}>
                {counts.confirmed}
                <span style={{ fontSize: 13, color: '#888', marginLeft: 4 }}>件</span>
              </div>
            </div>
            <div style={{ flex: '1 1 160px', background: '#f9f9f9', borderRadius: 8, padding: 16 }}>
              <div style={{ fontSize: 12, color: '#888' }}>「予約しました」クリック</div>
              <div style={{ fontSize: 26, fontWeight: 700, color: '#1A73E8' }}>
                {counts.clicked}
                <span style={{ fontSize: 13, color: '#888', marginLeft: 4 }}>件</span>
              </div>
            </div>
            <div style={{ flex: '1 1 160px', background: '#f9f9f9', borderRadius: 8, padding: 16 }}>
              <div style={{ fontSize: 12, color: '#888' }}>未予約</div>
              <div style={{ fontSize: 26, fontWeight: 700, color: '#E60012' }}>
                {counts.unbooked}
                <span style={{ fontSize: 13, color: '#888', marginLeft: 4 }}>件</span>
              </div>
            </div>
            <div style={{ flex: '1 1 160px', background: '#f9f9f9', borderRadius: 8, padding: 16 }}>
              <div style={{ fontSize: 12, color: '#888' }}>突合の候補（要確認）</div>
              <div style={{ fontSize: 26, fontWeight: 700, color: '#B26A00' }}>
                {counts.candidate}
                <span style={{ fontSize: 13, color: '#888', marginLeft: 4 }}>件</span>
              </div>
            </div>
          </div>
          <p style={{ fontSize: 12, color: '#888', marginBottom: 16, lineHeight: 1.7 }}>
            実予約の正はGoogleカレンダー（この一覧に反映）です。「予約しました」のクリックは
            サイト側の補助的な記録で、押しただけで予約が入っていないこともあります。
            GA4の booking_click / booking_confirmed も同じく補助指標です。
          </p>

          {historyBooking && (
            <div
              ref={historyCardRef}
              style={{
                background: '#FBFAF6',
                border: '1px solid #E8E2D2',
                borderLeft: '4px solid #1A4E7A',
                borderRadius: 8,
                padding: 14,
                marginBottom: 14,
                scrollMarginTop: 12,
              }}
            >
              <HistoryPanel
                key={historyBooking.id}
                booking={historyBooking}
                state={historyByBooking[historyBooking.id]}
                tagsAvailable={tagsAvailable}
                savingTag={savingTag}
                onToggleTag={(tag) => void toggleTag(historyBooking, tag)}
                onReload={() => void loadHistory(historyBooking.id)}
                onClose={() => setOpenHistoryId(null)}
              />
            </div>
          )}

          {mailBooking && (
            <div
              ref={mailCardRef}
              style={{
                background: '#FBFAF6',
                border: '1px solid #E8E2D2',
                borderLeft: '4px solid #E60012',
                borderRadius: 8,
                padding: 14,
                marginBottom: 14,
                scrollMarginTop: 12,
              }}
            >
              <MailForm
                key={mailBooking.id}
                booking={mailBooking}
                disabled={false}
                logAvailable={mailLogAvailable}
                lastSends={mailSends[mailBooking.id]}
                tagsAvailable={tagsAvailable}
                savingTag={savingTag}
                onToggleTag={(tag) => void toggleTag(mailBooking, tag)}
                onPatch={(patch) => onMailPatch(mailBooking.id, patch)}
                onSent={(templateId, sentAt) => onMailSent(mailBooking.id, templateId, sentAt)}
                onClose={() => setOpenMailId(null)}
              />
            </div>
          )}

          {openBooking && (
            <div
              ref={contractCardRef}
              style={{
                background: '#FBFAF6',
                border: '1px solid #E8E2D2',
                borderLeft: '4px solid #D4A017',
                borderRadius: 8,
                padding: 14,
                marginBottom: 14,
                scrollMarginTop: 12,
              }}
            >
              <ContractForm
                key={openBooking.id}
                booking={openBooking}
                disabled={!contractAvailable}
                onSaved={(patch) => onContractSaved(openBooking.id, patch)}
                onClose={() => setOpenContractId(null)}
              />
            </div>
          )}

          {rows.length === 0 ? (
            <div style={{ textAlign: 'center', padding: 40, color: '#999' }}>
              まだ申し込みはありません。
            </div>
          ) : shown.length === 0 ? (
            <div style={{ textAlign: 'center', padding: 40, color: '#999' }}>
              この条件に当てはまる申し込みはありません。
            </div>
          ) : (
            <>
              {/* PC: 表 / スマホ: カード（同じデータ・同じ操作） */}
              <div className={styles.desktopOnly}>
                <div className={styles.tableWrap}>
                  <table className={styles.table}>
                    <colgroup>
                      <col style={{ width: 132 }} />
                      <col style={{ width: 136 }} />
                      <col style={{ width: 122 }} />
                      <col style={{ width: 70 }} />
                      <col style={{ width: 92 }} />
                      <col style={{ width: 70 }} />
                      <col style={{ width: 90 }} />
                      <col style={{ width: 140 }} />
                      <col style={{ width: 124 }} />
                      <col style={{ width: 84 }} />
                    </colgroup>
                    <thead>
                      <tr>
                        <th style={{ ...thStyle, width: 132, left: 0 }} className={styles.stickyCol}>
                          氏名／入口
                        </th>
                        <th style={{ ...thStyle, width: 136 }}>連絡先・メール</th>
                        <th style={{ ...thStyle, width: 122 }}>今の状態／次にやること</th>
                        <th style={{ ...thStyle, width: 70 }}>申込</th>
                        <th style={{ ...thStyle, width: 92 }}>予約</th>
                        <th style={{ ...thStyle, width: 70 }}>実施</th>
                        <th style={{ ...thStyle, width: 90 }}>成約</th>
                        <th style={{ ...thStyle, width: 140 }}>アイディア・企画</th>
                        <th style={{ ...thStyle, width: 124 }}>その他</th>
                        <th style={{ ...thStyle, width: 84 }}>操作</th>
                      </tr>
                    </thead>
                    <tbody>
                      {shown.map((b) => {
                        const match = matchLabel(b.match_method);
                        const state = stateLabel(b.appointment_state);
                        const cancelledAppt = b.appointment_state === 'cancelled';
                        const contract = contractCell(b);
                        const sd = stageDates(b);
                        const nxt = nextAction(b);
                        return (
                          <tr key={b.id}>
                            <td className={`${styles.stickyCol}`} style={{ ...tdStyle, width: 132 }}>
                              <button
                                type="button"
                                onClick={() => toggleHistory(b.id)}
                                style={{
                                  padding: 0,
                                  border: 'none',
                                  background: 'none',
                                  textAlign: 'left',
                                  cursor: 'pointer',
                                  fontWeight: 700,
                                  fontSize: 13,
                                  color: '#1A2332',
                                }}
                                title="この行の履歴（時系列）を開きます"
                              >
                                {openHistoryId === b.id ? '▾ ' : '▸ '}
                                {b.name}
                              </button>
                              <div style={{ fontSize: 10, color: '#8a8474', marginTop: 2, lineHeight: 1.6 }}>
                                <span
                                  style={{
                                    display: 'inline-block',
                                    padding: '0 5px',
                                    marginRight: 4,
                                    borderRadius: 999,
                                    border: '1px solid #e0d9c6',
                                    color: '#6b6455',
                                    whiteSpace: 'nowrap',
                                  }}
                                  title="入口（どこから申し込んだか）"
                                >
                                  {b.source ? sourceLabel(b.source) : '入口不明'}
                                </span>
                                {b.rank && (
                                  <span
                                    style={{
                                      display: 'inline-block',
                                      padding: '0 5px',
                                      marginRight: 4,
                                      borderRadius: 999,
                                      background: '#EEF3E9',
                                      border: '1px solid #C9D8BF',
                                      color: '#2E5B1E',
                                      fontWeight: 700,
                                      whiteSpace: 'nowrap',
                                    }}
                                    title="スプレッドシートのランク"
                                  >
                                    ランク {b.rank}
                                  </span>
                                )}
                                {b.category ?? 'カテゴリー未入力'}
                              </div>
                              <div style={{ fontSize: 10, color: '#8a8474', lineHeight: 1.6 }}>
                                {b.age ? `${b.age}歳` : ''}
                                {b.age && b.gender ? '／' : ''}
                                {b.gender ?? ''}
                              </div>
                            </td>
                            <td style={{ ...tdStyle, width: 136 }}>
                              <a href={`mailto:${b.email}`} style={{ color: '#1A73E8', wordBreak: 'break-all', fontSize: 12 }}>
                                {b.email}
                              </a>
                              {b.contact_note && (
                                <div
                                  title={b.contact_note}
                                  style={{
                                    fontSize: 10,
                                    color: '#795548',
                                    marginTop: 3,
                                    overflow: 'hidden',
                                    textOverflow: 'ellipsis',
                                    whiteSpace: 'nowrap',
                                  }}
                                >
                                  メモ: {b.contact_note}
                                </div>
                              )}
                              <div style={{ fontSize: 10, color: '#8a8474', marginTop: 3 }}>
                                最終連絡: {b.last_contacted_at ? formatJst(b.last_contacted_at) : '未送信'}
                              </div>
                              <button
                                type="button"
                                onClick={() => toggleMail(b.id)}
                                title="テンプレートを選んで案内メールを送ります（宛先・本文を確認してから送信）"
                                style={{
                                  marginTop: 5,
                                  padding: '4px 9px',
                                  borderRadius: 4,
                                  border: '1px solid #E60012',
                                  background: openMailId === b.id ? '#E60012' : '#fff',
                                  color: openMailId === b.id ? '#fff' : '#E60012',
                                  fontSize: 11,
                                  fontWeight: 700,
                                  cursor: 'pointer',
                                  whiteSpace: 'nowrap',
                                }}
                              >
                                {openMailId === b.id ? '閉じる' : 'メールを送る'}
                              </button>
                            </td>
                            <td style={{ ...tdStyle, width: 122 }}>
                              <StageBadge booking={b} />
                              <div style={{ fontSize: 11, color: '#795548', marginTop: 4, lineHeight: 1.5 }}>
                                次: {nxt.label}
                              </div>
                              {rowErrors[b.id] && (
                                <div style={{ fontSize: 10, color: '#B71C1C', marginTop: 3, lineHeight: 1.5 }}>
                                  {rowErrors[b.id]}
                                </div>
                              )}
                            </td>
                            <td style={{ ...tdStyle, width: 70 }}>
                              <span className={styles.stageDate}>{formatDateShort(sd.appliedAt)}</span>
                            </td>
                            <td style={{ ...tdStyle, width: 92 }}>
                              <span className={styles.stageDate}>
                                {sd.bookedAt ? (
                                  <>
                                    {formatDateShort(sd.bookedAt)}
                                    {sd.bookedSource === 'click' && (
                                      <span style={{ fontSize: 9, color: '#B26A00', marginLeft: 3 }}>
                                        (クリック)
                                      </span>
                                    )}
                                  </>
                                ) : (
                                  <span style={{ color: '#999' }}>—</span>
                                )}
                              </span>
                              <span className={styles.stageSub} style={{ color: match.color }}>
                                {b.appointment_start_at
                                  ? `${formatTimeJst(b.appointment_start_at)} 突合 ${match.text}`
                                  : ''}
                                {b.appointment_start_at && cancelledAppt ? `・${state.text}` : ''}
                              </span>
                              <AppointmentSelect
                                booking={b}
                                saving={savingId === b.id}
                                onChange={(next) => void updateStatus(b.id, next)}
                              />
                            </td>
                            <td style={{ ...tdStyle, width: 70 }}>
                              <span className={styles.stageDate}>
                                {sd.implementedAt ? (
                                  formatDateShort(sd.implementedAt)
                                ) : (
                                  <span style={{ color: '#999' }}>—</span>
                                )}
                              </span>
                              {sd.implementedAt && (
                                <span className={styles.stageSub}>{formatTimeJst(sd.implementedAt)}</span>
                              )}
                            </td>
                            <td style={{ ...tdStyle, width: 90 }}>
                              <div style={{ color: contract.color, fontWeight: 700, fontSize: 12 }}>
                                {contract.text}
                              </div>
                              {contract.sub && (
                                <div style={{ fontSize: 10, color: '#888', fontWeight: 400 }}>
                                  {contract.sub}
                                </div>
                              )}
                            </td>
                            <td style={{ ...tdStyle, width: 140 }}>
                              <LongText value={b.idea} />
                            </td>
                            <td style={{ ...tdStyle, width: 124 }}>
                              <LongText value={b.other} />
                            </td>
                            <td style={{ ...tdStyle, width: 84 }}>
                              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                                <button
                                  type="button"
                                  onClick={() => toggleHistory(b.id)}
                                  title="この行の履歴（時系列）を開きます"
                                  style={{
                                    padding: '4px 8px',
                                    borderRadius: 4,
                                    border: '1px solid #C9D2DD',
                                    background: openHistoryId === b.id ? '#1A4E7A' : '#fff',
                                    color: openHistoryId === b.id ? '#fff' : '#1A4E7A',
                                    fontSize: 11,
                                    cursor: 'pointer',
                                    whiteSpace: 'nowrap',
                                  }}
                                >
                                  履歴
                                </button>
                                <button
                                  onClick={() => toggleContract(b.id)}
                                  disabled={!contractAvailable}
                                  title={
                                    contractAvailable
                                      ? b.contract_status
                                        ? '成約・失注・保留を変更します'
                                        : '成約・失注・保留を記録します'
                                      : 'SQLを実行すると使えます'
                                  }
                                  style={{
                                    padding: '4px 8px',
                                    borderRadius: 4,
                                    border: '1px solid ' + (contractAvailable ? '#D4A017' : '#E5E5E5'),
                                    background: '#fff',
                                    color: contractAvailable ? '#8A6D1F' : '#aaa',
                                    fontSize: 11,
                                    cursor: contractAvailable ? 'pointer' : 'not-allowed',
                                    whiteSpace: 'nowrap',
                                  }}
                                >
                                  {openContractId === b.id ? '閉じる' : '成約'}
                                </button>
                                {contractMessages[b.id] && (
                                  <div style={{ fontSize: 10, color: '#1B5E20' }}>{contractMessages[b.id]}</div>
                                )}
                                {confirmDeleteId === b.id ? (
                                  <div style={{ display: 'flex', gap: 4 }}>
                                    <button
                                      type="button"
                                      onClick={() => void deleteBooking(b.id)}
                                      disabled={deletingId === b.id}
                                      title="この申込を完全に削除します（元に戻せません）"
                                      style={{
                                        padding: '4px 8px',
                                        borderRadius: 4,
                                        border: '1px solid #B3261E',
                                        background: '#B3261E',
                                        color: '#fff',
                                        fontSize: 11,
                                        cursor: deletingId === b.id ? 'wait' : 'pointer',
                                        whiteSpace: 'nowrap',
                                      }}
                                    >
                                      {deletingId === b.id ? '削除中…' : '削除する'}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteId(null)}
                                      style={{
                                        padding: '4px 8px',
                                        borderRadius: 4,
                                        border: '1px solid #C9D2DD',
                                        background: '#fff',
                                        color: '#555',
                                        fontSize: 11,
                                        cursor: 'pointer',
                                        whiteSpace: 'nowrap',
                                      }}
                                    >
                                      やめる
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteId(b.id)}
                                    title="この申込を削除します（2回押すと確定）"
                                    style={{
                                      padding: '4px 8px',
                                      borderRadius: 4,
                                      border: '1px solid #E0C4C4',
                                      background: '#fff',
                                      color: '#B3261E',
                                      fontSize: 11,
                                      cursor: 'pointer',
                                      whiteSpace: 'nowrap',
                                    }}
                                  >
                                    削除
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className={styles.mobileOnly}>
                {shown.map((b) => {
                  const sd = stageDates(b);
                  const nxt = nextAction(b);
                  const contract = contractCell(b);
                  return (
                    <div key={b.id} className={styles.mobileCard}>
                      <div className={styles.mobileHead}>
                        <div style={{ minWidth: 0 }}>
                          <div className={styles.mobileName}>{b.name}</div>
                          <div className={styles.mobileMeta}>
                            {b.source ? sourceLabel(b.source) : '入口不明'}
                            {b.category ? `／${b.category}` : ''}
                            {b.age ? `／${b.age}歳` : ''}
                          </div>
                          <a
                            href={`mailto:${b.email}`}
                            style={{ fontSize: 12, color: '#1A73E8', wordBreak: 'break-all' }}
                          >
                            {b.email}
                          </a>
                        </div>
                        <StageBadge booking={b} />
                      </div>

                      <div className={styles.mobileStages}>
                        <div>
                          <span className={styles.mobileStageLabel}>申込</span>
                          <span className={styles.mobileStageValue}>{formatJst(sd.appliedAt)}</span>
                        </div>
                        <div>
                          <span className={styles.mobileStageLabel}>予約</span>
                          <span className={styles.mobileStageValue}>
                            {sd.bookedAt ? formatJst(sd.bookedAt) : '—'}
                            {sd.bookedSource === 'click' ? '（クリック）' : ''}
                          </span>
                        </div>
                        <div>
                          <span className={styles.mobileStageLabel}>実施</span>
                          <span className={styles.mobileStageValue}>
                            {sd.implementedAt ? formatJst(sd.implementedAt) : '—'}
                          </span>
                        </div>
                        <div>
                          <span className={styles.mobileStageLabel}>成約</span>
                          <span className={styles.mobileStageValue}>
                            {sd.contractedAt ?? contract.text}
                          </span>
                        </div>
                      </div>

                      <div className={styles.nextAction}>
                        <strong>次にやること</strong>
                        <span>{nxt.label}</span>
                      </div>

                      <div style={{ marginTop: 8 }}>
                        <div style={{ fontSize: 10, color: '#8a8474', marginBottom: 2 }}>アイディア・企画</div>
                        <LongText value={b.idea} />
                      </div>
                      {b.other && (
                        <div style={{ marginTop: 8 }}>
                          <div style={{ fontSize: 10, color: '#8a8474', marginBottom: 2 }}>その他</div>
                          <LongText value={b.other} />
                        </div>
                      )}

                      <div style={{ marginTop: 8, display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                        <AppointmentSelect
                          booking={b}
                          saving={savingId === b.id}
                          onChange={(next) => void updateStatus(b.id, next)}
                        />
                        <EventTagButtons
                          booking={b}
                          available={tagsAvailable}
                          savingKey={savingTag}
                          onToggle={(tag) => void toggleTag(b, tag)}
                        />
                      </div>

                      <div className={styles.mobileActions}>
                        <button
                          type="button"
                          onClick={() => toggleMail(b.id)}
                          style={{
                            padding: '7px 12px',
                            borderRadius: 6,
                            border: '1px solid #E60012',
                            background: '#E60012',
                            color: '#fff',
                            fontSize: 12,
                            fontWeight: 700,
                            cursor: 'pointer',
                          }}
                        >
                          メールを送る
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleHistory(b.id)}
                          title="この行の履歴（時系列）を開きます"
                          style={{
                            padding: '7px 12px',
                            borderRadius: 6,
                            border: '1px solid #C9D2DD',
                            background: '#fff',
                            color: '#1A4E7A',
                            fontSize: 12,
                            cursor: 'pointer',
                          }}
                        >
                          履歴を見る
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleContract(b.id)}
                          disabled={!contractAvailable}
                          style={{
                            padding: '7px 12px',
                            borderRadius: 6,
                            border: '1px solid #D4A017',
                            background: '#fff',
                            color: contractAvailable ? '#8A6D1F' : '#aaa',
                            fontSize: 12,
                            cursor: contractAvailable ? 'pointer' : 'not-allowed',
                          }}
                        >
                          {b.contract_status ? '成約を変更' : '成約を記録'}
                        </button>
                        {confirmDeleteId === b.id ? (
                          <>
                            <button
                              type="button"
                              onClick={() => void deleteBooking(b.id)}
                              disabled={deletingId === b.id}
                              style={{
                                padding: '7px 12px',
                                borderRadius: 6,
                                border: '1px solid #B3261E',
                                background: '#B3261E',
                                color: '#fff',
                                fontSize: 12,
                                fontWeight: 700,
                                cursor: deletingId === b.id ? 'wait' : 'pointer',
                              }}
                            >
                              {deletingId === b.id ? '削除中…' : '削除する'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              style={{
                                padding: '7px 12px',
                                borderRadius: 6,
                                border: '1px solid #C9D2DD',
                                background: '#fff',
                                color: '#555',
                                fontSize: 12,
                                cursor: 'pointer',
                              }}
                            >
                              やめる
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(b.id)}
                            style={{
                              padding: '7px 12px',
                              borderRadius: 6,
                              border: '1px solid #E0C4C4',
                              background: '#fff',
                              color: '#B3261E',
                              fontSize: 12,
                              cursor: 'pointer',
                            }}
                          >
                            削除
                          </button>
                        )}
                      </div>
                      <div style={{ fontSize: 10, color: '#8a8474', marginTop: 6 }}>
                        最終連絡: {b.last_contacted_at ? formatJst(b.last_contacted_at) : '未送信'}
                        {b.contact_note ? `／メモ: ${b.contact_note}` : ''}
                      </div>
                      {rowErrors[b.id] && (
                        <div style={{ fontSize: 11, color: '#B71C1C', marginTop: 4 }}>{rowErrors[b.id]}</div>
                      )}
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}
