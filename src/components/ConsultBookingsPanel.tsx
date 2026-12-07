'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { sourceLabel } from '@/lib/consult-dashboard';
import {
  CONSULT_MAIL_TEMPLATES,
  buildConsultMail,
  type ConsultMailTemplateId,
} from '@/lib/consult-mail';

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
 *   保存は既存の PATCH /api/admin/consult-bookings/[id] に成約の5項目を送るだけ。
 *   入力欄は行を開いたときだけ出す（表が縦に伸びすぎないように）。
 *   🔴 SQL（migration-consult-contracts-2026-12-06.sql）未実行のDBでは
 *      API が contractAvailable=false を返すので、上部に案内を出して**入力欄を無効化**する。
 *      「書いたのに保存されない」を起こさないため。
 *   🔴 成約の定義（月の計上）は src/lib/consult-dashboard.ts の先頭コメントが正。
 *
 * 2026-12-07 追加（t iku「説明会参加／セミナー参加／交流会参加ボタンを増やして、
 * このページから必要なメールが送れるように」）:
 *   1) 行ごとに**参加区分のトグル**（説明会／セミナー／交流会・複数可・もう一度押すと解除）
 *   2) 一覧に「参加」「最終連絡」の列（参加は短縮表記で横スクロールを増やさない）
 *   3) 行ごとの「メールを送る」→ テンプレート選択 → **宛先・件名・本文のプレビュー** →
 *      「この内容で送信」で確定（プレビュー前に送らない）
 *   🔴 送信の宛先・本文はサーバーがDBから組み立てる（画面からは templateId と追記だけ送る）。
 *   🔴 SQL（migration-consult-tags-mail-2026-12-07.sql）未実行のDBでは
 *      tagsAvailable=false が返るので、参加ボタンとメール送信を無効化して案内を1行出す。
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
  /** 入口（consult＝/consult診断、top-lp＝トップページ、lp＝/lp …）2026-12-07〜一覧に表示 */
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
  /** 成約の結果（成約／失注／保留／null）。SQL未実行のDBでは undefined */
  contract_status?: string | null;
  /** 成約の種別（スポット／フル／ENT） */
  contract_type?: string | null;
  /** 成約金額（円・税込） */
  contract_amount?: number | null;
  /** 成約日（YYYY-MM-DD） */
  contracted_at?: string | null;
  /** 任意メモ（失注理由など） */
  contract_note?: string | null;
  /** 参加した会（説明会／セミナー／交流会・複数可）。SQL未実行のDBでは undefined */
  event_tags?: string[] | null;
  /** 最後にこの画面からメールを送った日時 */
  last_contacted_at?: string | null;
  /** 連絡メモ（自由記入・2000文字まで） */
  contact_note?: string | null;
}

type FilterKey = 'all' | 'confirmed' | 'clicked' | 'unbooked' | 'candidate';

const APPOINTMENT_STATUSES = ['予約済', '実施', 'キャンセル', '変更'] as const;

/** 成約の結果と種別（APIの検証と同じ値。変えるときは両方そろえる） */
const CONTRACT_STATUSES = ['成約', '失注', '保留'] as const;
const CONTRACT_TYPES = ['スポット', 'フル', 'ENT'] as const;
/** 参加区分（APIの許可値と同じ。変えるときは両方そろえる） */
const EVENT_TAGS = ['説明会', 'セミナー', '交流会'] as const;
/** 一覧では短く出す（狭い画面で横スクロールを増やさないため） */
const EVENT_TAG_SHORT: Record<string, string> = {
  説明会: '説明',
  セミナー: 'セミ',
  交流会: '交流',
};
const MAX_CONTACT_NOTE = 2000;

/** 参加区分を配列で返す（未実行・null は空） */
function tagsOf(b: ConsultBooking): string[] {
  return Array.isArray(b.event_tags) ? b.event_tags : [];
}
const MAX_CONTRACT_AMOUNT = 100_000_000;

/** 金額を「120万円」の形にする（円表示が必要なのは入力欄の下だけ） */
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

/** 一覧の「成約」列に出す文字と色（未入力は —） */
function contractCell(b: ConsultBooking): { text: string; color: string; sub: string } {
  const status = (b.contract_status ?? '').trim();
  if (status === '成約') {
    const parts = ['成約'];
    if (b.contract_type) parts.push(b.contract_type);
    const amount = b.contract_amount === null || b.contract_amount === undefined
      ? ''
      : formatYenShort(Number(b.contract_amount));
    return {
      text: amount ? `${parts.join('・')} ${amount}` : parts.join('・'),
      color: '#1B5E20',
      sub: b.contracted_at ? `${b.contracted_at} 成約` : '成約日 未入力',
    };
  }
  if (status === '失注') return { text: '失注', color: '#B71C1C', sub: '' };
  if (status === '保留') return { text: '保留', color: '#B26A00', sub: '' };
  return { text: '—', color: '#999', sub: '' };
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

/**
 * 1行ぶんの成約の入力欄（行を開いたときだけ描く）。
 * 保存は既存の PATCH に成約の5項目を送る。予約状態には触らない。
 */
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
          // 種別・金額は「成約」のときだけ送る（失注・保留・未入力では消す）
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
            onChange={e => { setStatus(e.target.value); setSaved(''); }}
            style={fieldStyle}
          >
            <option value="">未入力</option>
            {CONTRACT_STATUSES.map(v => (
              <option key={v} value={v}>{v}</option>
            ))}
          </select>
        </div>
        <div style={{ flex: '0 0 120px', width: 120 }}>
          <label style={labelStyle}>種別</label>
          <select
            value={type}
            disabled={disabled || saving || !isWon}
            onChange={e => { setType(e.target.value); setSaved(''); }}
            style={fieldStyle}
          >
            <option value="">未選択</option>
            {CONTRACT_TYPES.map(v => (
              <option key={v} value={v}>{v}</option>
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
            onChange={e => { setAmount(e.target.value); setSaved(''); }}
            style={fieldStyle}
          />
          <span style={{ fontSize: 10, color: '#888' }}>
            {isWon && amount.replace(/[,\s]/g, '') !== '' && !Number.isNaN(Number(amount.replace(/[,\s]/g, '')))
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
            onChange={e => { setDate(e.target.value); setSaved(''); }}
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
            onChange={e => { setNote(e.target.value); setSaved(''); }}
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

/**
 * 1行ぶんの「メールを送る」パネル。
 *
 * テンプレートを選ぶ → **宛先・件名・本文のプレビュー** → 「この内容で送信」で確定する。
 * 🔴 文面を作る関数はサーバーと同じ（src/lib/consult-mail.ts）なので、
 *    画面で見た文面がそのまま送られる。画面から送るのは templateId と追記だけ。
 * 🔴 プレビューを見るだけでは送信しない（送信はボタンを押したときだけ）。
 */
function MailForm({
  booking,
  disabled,
  onPatch,
  onClose,
}: {
  booking: ConsultBooking;
  disabled: boolean;
  onPatch: (patch: Partial<ConsultBooking>) => void;
  onClose: () => void;
}) {
  const [templateId, setTemplateId] = useState<ConsultMailTemplateId>('schedule');
  const [extraNote, setExtraNote] = useState('');
  const [note, setNote] = useState(booking.contact_note ?? '');
  const [savingNote, setSavingNote] = useState(false);
  const [noteMessage, setNoteMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<{ sentTo: string; lastContactedAt: string | null } | null>(null);

  const content = useMemo(
    () => buildConsultMail(templateId, { name: booking.name, extraNote }),
    [templateId, booking.name, extraNote]
  );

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
      setResult({ sentTo, lastContactedAt });
      onPatch({ last_contacted_at: lastContactedAt ?? booking.last_contacted_at ?? null });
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

      {/* 1) テンプレートを選ぶ */}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
        {CONSULT_MAIL_TEMPLATES.map(t => {
          const active = templateId === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => { setTemplateId(t.id); setResult(null); setError(''); }}
              disabled={disabled || sending}
              title={t.description}
              style={{
                flex: '0 1 auto',
                textAlign: 'left',
                padding: '7px 12px',
                borderRadius: 6,
                border: '1px solid ' + (active ? '#1A2332' : '#ddd'),
                background: active ? '#1A2332' : '#fff',
                color: active ? '#fff' : '#333',
                fontSize: 12,
                fontWeight: active ? 700 : 400,
                cursor: disabled || sending ? 'not-allowed' : 'pointer',
              }}
            >
              {t.label}
            </button>
          );
        })}
      </div>
      <p style={{ fontSize: 11, color: '#666', margin: '0 0 10px' }}>
        {CONSULT_MAIL_TEMPLATES.find(t => t.id === templateId)?.description}
      </p>

      {/* 2) 追記（任意） */}
      <div style={{ marginBottom: 10 }}>
        <label style={labelStyle}>追記（任意・差し込みたい一文があれば）</label>
        <textarea
          value={extraNote}
          disabled={disabled || sending}
          maxLength={2000}
          rows={2}
          placeholder="例: 12月10日（木）の回はいかがでしょうか。"
          onChange={e => { setExtraNote(e.target.value); setResult(null); }}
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

      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginTop: 10 }}>
        <button
          type="button"
          onClick={() => void send()}
          disabled={disabled || sending}
          style={{
            padding: '8px 18px',
            borderRadius: 6,
            border: 'none',
            background: disabled ? '#ccc' : '#E60012',
            color: '#fff',
            fontSize: 12,
            fontWeight: 700,
            cursor: disabled || sending ? 'not-allowed' : 'pointer',
          }}
        >
          {sending ? '送信中…' : 'この内容で送信'}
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
          <strong>送信しました（{result.sentTo}）</strong>
          <div style={{ fontSize: 11, color: '#2E7D32', marginTop: 2 }}>
            {result.lastContactedAt
              ? `最終連絡：${formatJst(result.lastContactedAt)}`
              : '最終連絡日時は、SQL実行後に記録されるようになります（送信は完了しています）'}
          </div>
        </div>
      )}

      {/* 4) 連絡メモ（メールを送らなくても保存できる） */}
      <div style={{ marginTop: 14, paddingTop: 12, borderTop: '1px solid #eee' }}>
        <label style={labelStyle}>連絡メモ（任意・2000文字まで）</label>
        <textarea
          value={note}
          disabled={disabled || savingNote}
          maxLength={MAX_CONTACT_NOTE}
          rows={2}
          placeholder="例: 12/9に電話。返信待ち。"
          onChange={e => { setNote(e.target.value); setNoteMessage(''); }}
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
            disabled={disabled || savingNote}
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
            {savingNote ? '保存中…' : 'メモを保存'}
          </button>
          {noteMessage && <span style={{ fontSize: 11, color: '#1B5E20' }}>{noteMessage}</span>}
        </div>
      </div>

      {disabled && (
        <div style={{ fontSize: 11, color: '#795548', marginTop: 8 }}>
          参加区分・連絡メモの欄がDBにないため、送信と保存はできません（上の案内のSQLを1回実行してください）。
        </div>
      )}
    </div>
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
  /** 更新中の申込ID（二重送信よけ） */
  const [savingId, setSavingId] = useState<string | null>(null);
  /** 行ごとの更新エラー */
  const [rowErrors, setRowErrors] = useState<Record<string, string>>({});
  /** 「今すぐ取得」の実行中 */
  const [syncing, setSyncing] = useState(false);
  /** 「今すぐ取得」の結果メッセージ */
  const [syncMessage, setSyncMessage] = useState('');
  const [syncError, setSyncError] = useState('');
  /** 成約の記録列がDBにあるか（SQL未実行なら false＝入力欄を無効化） */
  const [contractAvailable, setContractAvailable] = useState(true);
  /** 成約の入力欄を開いている行（1行だけ） */
  const [openContractId, setOpenContractId] = useState<string | null>(null);
  /** 成約を保存した行の短いメッセージ */
  const [contractMessages, setContractMessages] = useState<Record<string, string>>({});
  /** 参加区分・連絡メモの列がDBにあるか（SQL未実行なら false＝ボタンとメールを無効化） */
  const [tagsAvailable, setTagsAvailable] = useState(true);
  /** 参加区分を送信中の「行ID:区分」（二重送信よけ） */
  const [savingTag, setSavingTag] = useState<string | null>(null);
  /** メールのパネルを開いている行（1行だけ） */
  const [openMailId, setOpenMailId] = useState<string | null>(null);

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
   * 参加区分のトグル（説明会／セミナー／交流会・複数可）。
   * 押すと即時に PATCH して event_tags を**配列ごと**置き換える（もう一度押すと解除）。
   * 🔴 楽観更新はしない（保存できた値だけを画面に反映し、失敗はその行に出す）。
   */
  const toggleTag = async (booking: ConsultBooking, tag: string) => {
    const key = `${booking.id}:${tag}`;
    const current = tagsOf(booking);
    const next = current.includes(tag) ? current.filter(t => t !== tag) : [...current, tag];
    setSavingTag(key);
    setRowErrors(prev => {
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
        setRowErrors(prev => ({ ...prev, [booking.id]: json.error || '参加を記録できませんでした' }));
        return;
      }
      setBookings(prev =>
        (prev ?? []).map(b =>
          b.id === booking.id ? { ...b, event_tags: json.booking?.event_tags ?? next } : b
        )
      );
    } catch {
      setRowErrors(prev => ({ ...prev, [booking.id]: '参加を記録できませんでした（通信エラー）' }));
    } finally {
      setSavingTag(null);
    }
  };

  /** 成約を保存したあと：行の値を差し替え、入力欄を閉じる */
  const onContractSaved = (id: string, patch: Partial<ConsultBooking>) => {
    setBookings(prev => (prev ?? []).map(b => (b.id === id ? { ...b, ...patch } : b)));
    setRowErrors(prev => {
      const copy = { ...prev };
      delete copy[id];
      return copy;
    });
    setContractMessages(prev => ({ ...prev, [id]: '成約を保存しました' }));
    setOpenContractId(null);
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

  /** 成約の入力欄に出す行（開いている1行だけ） */
  const openBooking = useMemo(
    () => rows.find(b => b.id === openContractId) ?? null,
    [rows, openContractId]
  );
  const contractCardRef = useRef<HTMLDivElement | null>(null);
  const mailCardRef = useRef<HTMLDivElement | null>(null);

  /** メールのパネルに出す行（開いている1行だけ） */
  const mailBooking = useMemo(
    () => rows.find(b => b.id === openMailId) ?? null,
    [rows, openMailId]
  );

  /** 「メールを送る」の開閉。成約カードとは同時に出さない（表が縦に伸びすぎないように） */
  const toggleMail = (id: string) => {
    const next = openMailId === id ? null : id;
    setOpenMailId(next);
    if (next) {
      setOpenContractId(null);
      window.setTimeout(() => {
        mailCardRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      }, 60);
    }
  };

  /** メール送信・連絡メモの保存で行の値を差し替える */
  const onMailPatch = (id: string, patch: Partial<ConsultBooking>) => {
    setBookings(prev => (prev ?? []).map(b => (b.id === id ? { ...b, ...patch } : b)));
  };

  /**
   * 成約の入力欄を開く。
   * 🔴 表は横スクロールする（スマホでもPCでも）ので、入力欄は表の外の全幅カードに出す。
   *    開いたときにカードが見えるところまでスクロールする（下の行から開いたとき用）。
   */
  const toggleContract = useCallback(
    (id: string) => {
      setContractMessages(prev => {
        const copy = { ...prev };
        delete copy[id];
        return copy;
      });
      const next = openContractId === id ? null : id;
      setOpenContractId(next);
      if (next) {
        window.setTimeout(() => {
          contractCardRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' });
        }, 60);
      }
    },
    [openContractId]
  );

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
        {/* 🔴 スマホ（390px）でコントロール行がはみ出してページ全体が横スクロールするため、
            折り返し（flexWrap）と縮小許可（minWidth:0）を入れる。 */}
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', minWidth: 0 }}>
          <select
            value={filter}
            onChange={e => setFilter(e.target.value as FilterKey)}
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

      {!contractAvailable && (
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
          <strong>成約の記録欄はまだDBにありません（SQL1本で追加できます）。</strong>
          <br />
          Supabase の SQL Editor で
          <code style={{ background: '#fff', padding: '1px 6px', borderRadius: 4, margin: '0 4px' }}>
            migration-consult-contracts-2026-12-06.sql
          </code>
          を実行すると、下の「成約」から記録できるようになります（実行するまで入力欄は無効です）。
        </div>
      )}

      {!tagsAvailable && (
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
          <strong>参加区分・連絡メモの欄はまだDBにありません（SQL1本で追加できます）。</strong>
          <br />
          Supabase の SQL Editor で
          <code style={{ background: '#fff', padding: '1px 6px', borderRadius: 4, margin: '0 4px' }}>
            migration-consult-tags-mail-2026-12-07.sql
          </code>
          を実行すると、参加のボタンとメール送信が使えるようになります（実行するまでは無効です）。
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
                disabled={!tagsAvailable}
                onPatch={patch => onMailPatch(mailBooking.id, patch)}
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
                onSaved={patch => onContractSaved(openBooking.id, patch)}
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
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                <thead>
                  <tr>
                    <th style={thStyle}>受信日時</th>
                    <th style={thStyle}>氏名</th>
                    <th style={thStyle}>入口</th>
                    <th style={thStyle}>カテゴリー</th>
                    <th style={thStyle}>年齢</th>
                    <th style={thStyle}>メール</th>
                    <th style={thStyle}>希望金額</th>
                    <th style={thStyle}>アイディア・企画</th>
                    <th style={thStyle}>その他</th>
                    <th style={thStyle}>予約日時（カレンダー）</th>
                    <th style={thStyle}>予約状態</th>
                    <th style={thStyle}>参加</th>
                    <th style={thStyle}>最終連絡</th>
                    <th style={thStyle}>成約</th>
                    <th style={thStyle}>突合</th>
                    <th style={thStyle}>「予約しました」クリック</th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map(b => {
                    const match = matchLabel(b.match_method);
                    const state = stateLabel(b.appointment_state);
                    const cancelledAppt = b.appointment_state === 'cancelled';
                    const contract = contractCell(b);
                    return (
                      <tr key={b.id}>
                        <td style={{ ...tdStyle, whiteSpace: 'nowrap' }}>{formatJst(b.created_at)}</td>
                        <td style={{ ...tdStyle, fontWeight: 700, whiteSpace: 'nowrap' }}>{b.name}</td>
                        <td style={{ ...tdStyle, whiteSpace: 'nowrap', fontSize: 12, color: '#333' }}>
                          {b.source ? sourceLabel(b.source) : '—'}
                        </td>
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
                        <td style={tdStyle}>
                          <div style={{ display: 'flex', gap: 3, flexWrap: 'nowrap' }}>
                            {EVENT_TAGS.map(tag => {
                              const active = tagsOf(b).includes(tag);
                              const busy = savingTag === `${b.id}:${tag}`;
                              return (
                                <button
                                  key={tag}
                                  type="button"
                                  onClick={() => void toggleTag(b, tag)}
                                  disabled={!tagsAvailable || busy}
                                  title={active ? `${tag}参加を取り消す` : `${tag}参加を記録`}
                                  style={{
                                    padding: '3px 5px',
                                    borderRadius: 4,
                                    border: '1px solid ' + (active ? '#1A2332' : '#ddd'),
                                    background: active ? '#1A2332' : '#fff',
                                    color: active ? '#fff' : tagsAvailable ? '#666' : '#bbb',
                                    fontSize: 11,
                                    fontWeight: active ? 700 : 400,
                                    cursor: !tagsAvailable || busy ? 'not-allowed' : 'pointer',
                                    whiteSpace: 'nowrap',
                                  }}
                                >
                                  {active ? '✓' : ''}
                                  {EVENT_TAG_SHORT[tag] ?? tag}
                                </button>
                              );
                            })}
                          </div>
                        </td>
                        <td style={{ ...tdStyle, whiteSpace: 'nowrap' }}>
                          <div style={{ fontSize: 12 }}>
                            {b.last_contacted_at ? (
                              <span style={{ color: '#333' }}>{formatJst(b.last_contacted_at)}</span>
                            ) : (
                              <span style={{ color: '#999' }}>未送信</span>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => toggleMail(b.id)}
                            disabled={!tagsAvailable}
                            title={tagsAvailable ? 'テンプレートを選んで案内メールを送ります' : 'SQLを実行すると使えます'}
                            style={{
                              marginTop: 4,
                              padding: '3px 8px',
                              borderRadius: 4,
                              border: '1px solid ' + (tagsAvailable ? '#C9D2DD' : '#E5E5E5'),
                              background: openMailId === b.id ? '#1A2332' : '#fff',
                              color: openMailId === b.id ? '#fff' : tagsAvailable ? '#1A4E7A' : '#aaa',
                              fontSize: 11,
                              cursor: tagsAvailable ? 'pointer' : 'not-allowed',
                              whiteSpace: 'nowrap',
                            }}
                          >
                            {openMailId === b.id ? '閉じる' : 'メールを送る'}
                          </button>
                          {b.contact_note && (
                            <div
                              title={b.contact_note}
                              style={{
                                fontSize: 11,
                                color: '#795548',
                                marginTop: 4,
                                maxWidth: 180,
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                whiteSpace: 'nowrap',
                              }}
                            >
                              {b.contact_note}
                            </div>
                          )}
                        </td>
                        <td style={{ ...tdStyle, whiteSpace: 'nowrap' }}>
                          <div style={{ color: contract.color, fontWeight: 700 }}>{contract.text}</div>
                          {contract.sub && (
                            <div style={{ fontSize: 11, color: '#888', fontWeight: 400 }}>{contract.sub}</div>
                          )}
                          <button
                            onClick={() => toggleContract(b.id)}
                            disabled={!contractAvailable}
                            title={contractAvailable ? '成約・失注・保留を記録します' : 'SQLを実行すると使えます'}
                            style={{
                              marginTop: 4,
                              padding: '3px 8px',
                              borderRadius: 4,
                              border: '1px solid ' + (contractAvailable ? '#C9D2DD' : '#E5E5E5'),
                              background: '#fff',
                              color: contractAvailable ? '#1A4E7A' : '#aaa',
                              fontSize: 11,
                              cursor: contractAvailable ? 'pointer' : 'not-allowed',
                            }}
                          >
                            {openContractId === b.id
                              ? '閉じる'
                              : (b.contract_status ? '変更' : '記録する')}
                          </button>
                          {contractMessages[b.id] && (
                            <div style={{ fontSize: 11, color: '#1B5E20', marginTop: 2 }}>
                              {contractMessages[b.id]}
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
