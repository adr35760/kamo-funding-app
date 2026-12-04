import { attendeeEmails, normalizeEventStatus, type CalendarEvent } from '@/lib/google-calendar';
import { normalizeEmailForMatch } from '@/lib/email-address';

/**
 * カレンダーの予定と /consult の申込を突き合わせる（2026-12-04・P0-4）。
 *
 * 🔴 方針: **勝手に確定しない**。
 *   - メールが一致 → 一致（email_exact / email_normalized）
 *   - 時刻が近いだけ → 候補（time_window）。人が管理画面で見て決める
 *   - 同じメールの申込が複数ある → 候補（time_window）。取り違えを避けるため
 *
 * ここは外部I/Oを持たない純粋な関数だけにしてある（テストしやすいように）。
 */

export type MatchMethod = 'email_exact' | 'email_normalized' | 'time_window' | 'none';

export interface ConsultRow {
  id: string;
  email: string | null;
  created_at: string | null;
}

export interface MatchResult {
  consultId: string | null;
  method: MatchMethod;
}

/** 時刻による候補の許容幅（分） */
export const TIME_WINDOW_MINUTES = 30;

export interface Matcher {
  /** 正規化前のメール（小文字・空白除去）→ 申込 */
  exact: Map<string, ConsultRow[]>;
  /** 正規化したメール（+以降除去）→ 申込 */
  normalized: Map<string, ConsultRow[]>;
  /** 時刻で探すための全件 */
  all: ConsultRow[];
}

export function buildMatcher(consults: ConsultRow[]): Matcher {
  const exact = new Map<string, ConsultRow[]>();
  const normalized = new Map<string, ConsultRow[]>();
  const all: ConsultRow[] = [];

  for (const c of consults) {
    const raw = (c.email ?? '').toLowerCase().replace(/\s+/g, '');
    if (!raw || !raw.includes('@')) continue;
    all.push(c);
    push(exact, raw, c);
    const norm = normalizeEmailForMatch(raw);
    if (norm) push(normalized, norm, c);
  }

  return { exact, normalized, all };
}

function push(map: Map<string, ConsultRow[]>, key: string, row: ConsultRow): void {
  const list = map.get(key);
  if (list) list.push(row);
  else map.set(key, [row]);
}

/**
 * 1つの予定を突き合わせる。
 *
 * @param prior 前回の結果（メール一致を候補に落とさないために使う）
 * @param claimed すでに他の予定に当てた申込（二重に当てない）
 */
export function matchAppointment(params: {
  event: CalendarEvent;
  startAt: string | null;
  matcher: Matcher;
  claimed: Set<string>;
  prior?: { consultId: string | null; method: string | null } | null;
}): MatchResult {
  const { event, startAt, matcher, claimed, prior } = params;
  const status = normalizeEventStatus(event.status);

  // 前回メールで一致していたものは、そのまま残す（毎時の上書きで落とさない）
  if (prior?.consultId && (prior.method === 'email_exact' || prior.method === 'email_normalized')) {
    if (matcher.all.some(c => c.id === prior.consultId)) {
      return { consultId: prior.consultId, method: prior.method as MatchMethod };
    }
  }

  const emails = attendeeEmails(event);

  // 1) 完全一致
  const exactHits = uniqById(
    emails.flatMap(e => matcher.exact.get(e) ?? []).filter(c => !claimed.has(c.id))
  );
  if (exactHits.length === 1) return { consultId: exactHits[0].id, method: 'email_exact' };
  if (exactHits.length > 1) return nearestAsCandidate(exactHits, startAt);

  // 2) 正規化一致（+以降の除去など）
  const normHits = uniqById(
    emails
      .map(e => normalizeEmailForMatch(e))
      .flatMap(e => (e ? matcher.normalized.get(e) ?? [] : []))
      .filter(c => !claimed.has(c.id))
  );
  if (normHits.length === 1) return { consultId: normHits[0].id, method: 'email_normalized' };
  if (normHits.length > 1) return nearestAsCandidate(normHits, startAt);

  // 3) 時刻の近さで「候補」。キャンセル済みには候補を作らない
  if (status === 'cancelled' || !startAt) return { consultId: null, method: 'none' };

  const startMs = new Date(startAt).getTime();
  if (Number.isNaN(startMs)) return { consultId: null, method: 'none' };

  const windowMs = TIME_WINDOW_MINUTES * 60 * 1000;
  let best: ConsultRow | null = null;
  let bestDiff = Number.POSITIVE_INFINITY;

  for (const c of matcher.all) {
    if (claimed.has(c.id)) continue;
    const createdMs = c.created_at ? new Date(c.created_at).getTime() : NaN;
    if (Number.isNaN(createdMs)) continue;
    const diff = Math.abs(createdMs - startMs);
    if (diff > windowMs) continue;
    if (diff < bestDiff) {
      bestDiff = diff;
      best = c;
    }
  }

  if (best) return { consultId: best.id, method: 'time_window' };
  return { consultId: null, method: 'none' };
}

/** 複数候補があるとき: 開始時刻に一番近い1件を「候補」として返す（一致にはしない） */
function nearestAsCandidate(hits: ConsultRow[], startAt: string | null): MatchResult {
  const startMs = startAt ? new Date(startAt).getTime() : NaN;
  if (Number.isNaN(startMs)) return { consultId: hits[0].id, method: 'time_window' };

  let best = hits[0];
  let bestDiff = Number.POSITIVE_INFINITY;
  for (const c of hits) {
    const createdMs = c.created_at ? new Date(c.created_at).getTime() : NaN;
    if (Number.isNaN(createdMs)) continue;
    const diff = Math.abs(createdMs - startMs);
    if (diff < bestDiff) {
      bestDiff = diff;
      best = c;
    }
  }
  return { consultId: best.id, method: 'time_window' };
}

function uniqById(rows: ConsultRow[]): ConsultRow[] {
  const seen = new Set<string>();
  const out: ConsultRow[] = [];
  for (const r of rows) {
    if (seen.has(r.id)) continue;
    seen.add(r.id);
    out.push(r);
  }
  return out;
}
