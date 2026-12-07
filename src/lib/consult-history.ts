import type { ConsultMailTemplateId } from '@/lib/consult-mail';

/**
 * 相談（/consult）の「流れ」と「履歴」の共通部品（2026-12-07 t iku 依頼）。
 *
 * 🔴 このファイルは**画面と API の両方**から使う純粋な関数だけを置く
 *    （DB・Next.js・外部SDKに依存しない）。DBへの記録は consult-history-server.ts。
 *
 * 流れ（4段）は既存の列から求める。列の意味は変えない:
 *   申込   … consult_bookings.created_at
 *   予約   … appointment_bookings.start_at（カレンダーの実予約が正）
 *            実予約が無いが booked_at（サイトの「予約しました」クリック）がある人は
 *            その日時を「クリックのみ」として出す（予約と混同させない）
 *   実施   … consult_bookings.implemented_at
 *   成約   … consult_bookings.contracted_at（contract_status='成約' のとき）
 *   キャンセル … appointment_status='キャンセル' または カレンダー status='cancelled'
 *
 * 🔴 判定の優先順位（1つだけ「今の状態」を出す）:
 *   成約 > 失注 > 保留 > 実施 > キャンセル > 予約済 > 申込のみ
 */

export interface ConsultStageInput {
  created_at: string;
  booked_at?: string | null;
  appointment_start_at?: string | null;
  appointment_end_at?: string | null;
  appointment_state?: string | null;
  appointment_status?: string | null;
  implemented_at?: string | null;
  contracted_at?: string | null;
  contract_status?: string | null;
  last_contacted_at?: string | null;
}

export interface StageDates {
  appliedAt: string | null;
  /** 予約の日時（カレンダー優先） */
  bookedAt: string | null;
  /** 予約の根拠。calendar＝カレンダーの実予約／click＝サイトの「予約しました」だけ */
  bookedSource: 'calendar' | 'click' | null;
  implementedAt: string | null;
  contractedAt: string | null;
  cancelled: boolean;
}

/** 4段の日付を求める（一覧の列に出す） */
export function stageDates(b: ConsultStageInput): StageDates {
  const live = Boolean(b.appointment_start_at) && b.appointment_state !== 'cancelled';
  return {
    appliedAt: b.created_at || null,
    bookedAt: live
      ? (b.appointment_start_at as string)
      : b.booked_at ?? b.appointment_start_at ?? null,
    bookedSource: live ? 'calendar' : b.booked_at ? 'click' : b.appointment_start_at ? 'calendar' : null,
    implementedAt: b.implemented_at ?? null,
    contractedAt: b.contract_status === '成約' ? b.contracted_at ?? null : null,
    cancelled: b.appointment_state === 'cancelled' || b.appointment_status === 'キャンセル',
  };
}

export type StageKey =
  | 'applied'
  | 'booked'
  | 'implemented'
  | 'contracted'
  | 'cancelled'
  | 'lost'
  | 'hold';

export interface StageState {
  key: StageKey;
  label: string;
  color: string;
  background: string;
}

const STAGE_STATES: Record<StageKey, StageState> = {
  applied: { key: 'applied', label: '申込のみ', color: '#7A5C00', background: '#FFF3CD' },
  booked: { key: 'booked', label: '予約済', color: '#1A4E7A', background: '#E3EEF9' },
  implemented: { key: 'implemented', label: '実施済', color: '#2E7D32', background: '#E6F4E7' },
  contracted: { key: 'contracted', label: '成約', color: '#1B5E20', background: '#D7EFD9' },
  cancelled: { key: 'cancelled', label: 'キャンセル', color: '#B71C1C', background: '#FDECEA' },
  lost: { key: 'lost', label: '失注', color: '#B71C1C', background: '#FDECEA' },
  hold: { key: 'hold', label: '保留', color: '#B26A00', background: '#FFF1DE' },
};

/** 今の状態を1つ返す（一覧の「状態」列） */
export function currentStage(b: ConsultStageInput): StageState {
  const contract = (b.contract_status ?? '').trim();
  if (contract === '成約') return STAGE_STATES.contracted;
  if (contract === '失注') return STAGE_STATES.lost;
  if (contract === '保留') return STAGE_STATES.hold;
  if (b.implemented_at || b.appointment_status === '実施') return STAGE_STATES.implemented;
  if (b.appointment_state === 'cancelled' || b.appointment_status === 'キャンセル') {
    return STAGE_STATES.cancelled;
  }
  if (b.appointment_start_at || b.booked_at || b.appointment_status) return STAGE_STATES.booked;
  return STAGE_STATES.applied;
}

export interface NextAction {
  /** 一覧の1行に出す短い指示 */
  label: string;
  /** どのメールを送るのが自然か（リマインド等）。無ければ null */
  template: ConsultMailTemplateId | null;
}

/** 「次にやること」を状態から決める（運営が迷わないように1つだけ出す） */
export function nextAction(b: ConsultStageInput): NextAction {
  const state = currentStage(b).key;
  if (state === 'contracted') return { label: '請求書の送付・実施案内', template: null };
  if (state === 'lost') return { label: '完了（希望あれば再案内）', template: null };
  if (state === 'hold') return { label: '次回の連絡日を決める', template: 'thanks' };
  if (state === 'implemented') return { label: 'お礼→成約を記録', template: 'thanks' };
  if (state === 'cancelled') return { label: '日程を再案内', template: 'schedule' };
  if (state === 'booked') return { label: '前日にリマインド', template: 'reminder_day_before' };
  return { label: '日程案内を送る', template: 'schedule' };
}

/* ------------------------------------------------------------------ */
/* 履歴（consult_booking_events）                                       */
/* ------------------------------------------------------------------ */

export interface ConsultHistoryItem {
  id: string;
  booking_id: string;
  /** application / booking_click / appointment / implemented / contract / status / email / note / tag */
  kind: string;
  title: string;
  detail: string | null;
  from_value: string | null;
  to_value: string | null;
  actor: string | null;
  occurred_at: string;
}

export interface HistoryKindMeta {
  label: string;
  color: string;
  /** 点の色（時系列の左端） */
  dot: string;
}

const HISTORY_KINDS: Record<string, HistoryKindMeta> = {
  application: { label: '申込', color: '#7A5C00', dot: '#D4A017' },
  booking_click: { label: '予約クリック', color: '#1A4E7A', dot: '#1A73E8' },
  appointment: { label: 'カレンダー', color: '#1A4E7A', dot: '#1A73E8' },
  implemented: { label: '実施', color: '#2E7D32', dot: '#2E7D32' },
  cancelled: { label: 'キャンセル', color: '#B71C1C', dot: '#E60012' },
  status: { label: '予約状態', color: '#1A2332', dot: '#1A2332' },
  contract: { label: '成約', color: '#1B5E20', dot: '#1B5E20' },
  email: { label: 'メール', color: '#6A1B9A', dot: '#8E24AA' },
  note: { label: 'メモ', color: '#795548', dot: '#A1887F' },
  tag: { label: '参加', color: '#00695C', dot: '#00897B' },
};

export function historyKindMeta(kind: string): HistoryKindMeta {
  return HISTORY_KINDS[kind] ?? { label: kind, color: '#666', dot: '#999' };
}

/** 履歴を古い順（左→右・上→下で読める順）に並べる */
export function sortHistory(items: ConsultHistoryItem[]): ConsultHistoryItem[] {
  return [...items].sort((a, b) => {
    const ta = new Date(a.occurred_at).getTime();
    const tb = new Date(b.occurred_at).getTime();
    if (Number.isNaN(ta) || Number.isNaN(tb)) return 0;
    return ta - tb;
  });
}
