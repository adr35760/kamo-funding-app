import type { SupabaseClient } from '@supabase/supabase-js';
import { getSupabaseAdmin } from '@/lib/supabase-admin';
import { appendConsultHistory } from '@/lib/consult-history-server';
import {
  SheetError,
  getConsultSheetId,
  isSheetsConfigured,
  readConsultSheetValues,
} from '@/lib/google-sheets';

/**
 * Googleスプレッドシート「申込者」タブ → 管理画面「相談（/consult）」一覧の同期
 * （2026-12-12 t iku依頼）。
 *
 * 呼び出し元は3つ:
 *   - /api/cron/sheet-sync          … Vercel Cron・毎日 8:00 JST（23:00 UTC）
 *   - /api/admin/consult/sync       … 管理画面の「今すぐ同期」ボタン
 *   - scripts/consult-sheet-dryrun.mts … 手元での確認（読み取りのみ）
 *
 * ■ 反映のルール（t iku の案のとおり。変えた点は下の「変えた点」に書く）
 *   1) 突合キーはメールアドレス（小文字化・前後空白除去）。一致する consult_bookings を
 *      更新し、無ければ新規作成（source='sheet'）。
 *   2) 上書きする項目: 氏名 / カテゴリ / 希望金額(amount) / 企画内容(idea) /
 *      メモ(contact_note) / 最終送信日時(last_contacted_at) / ランク(rank) /
 *      状態(appointment_status)
 *   3) 🔴 **シートの空欄で既存の値を消さない**（空欄はスキップ）。
 *   4) シートに無い申込は削除しない・触らない。
 *   5) 値が変わった行だけ consult_booking_events に1行残す（毎回全件に作らない）。
 *   6) 同日に何度走っても結果が同じ（冪等）。1行の失敗で全体を止めない。
 *
 * ■ 変えた点（理由つき）
 *   - **状態「日程調整中」は appointment_status を触らない**。
 *     管理画面の選択肢は 予約済／実施／キャンセル／変更 の4つで「予約なし」が無い。
 *     ここで何かを入れると「予約済」に見えてしまう（＝カレンダー取込の結果を壊す）。
 *     「面談予定あり」→ 予約済、「面談済み」→ 実施 だけ反映する。
 *   - **セルに複数のメールがある行は、どれか1つが一致すれば同じ人とみなす**
 *     （実際のシートに「a@x, b@y」の行があり、同じ人が2行に分かれているため）。
 *   - **「（未入力）」「（企画・その他の相談事項の記入はありません）」等の定型文は空欄扱い**。
 *     そのまま入れると既存の企画内容を定型文で上書きしてしまう。
 *   - **同じ人がシートに複数行あるときは後ろの行を優先**（シートの並びが正）。
 *     1回の実行で1人につき更新も履歴も1回だけ。
 *
 * ■ 検証の前提
 *   - ランク列（`consult_bookings.rank`）が未作成のDBでは、ランクだけ飛ばして続行し
 *     `needsMigration=true` を返す（他の項目は動く）。
 *   - 実行結果の保存先 `sheet_sync_runs` が未作成でも同期自体は動く（記録だけ残らない）。
 *
 * 🔴 個人情報（氏名・メール・企画内容）はログに出す・レスポンスに含めない。
 *    返すのは件数と、行番号つきの短いエラー理由だけ。
 */

/** 新規作成した申込の入口。管理画面の source 表示は consult-dashboard.ts が持つ */
export const SHEET_SOURCE = 'sheet';

export const SHEET_COLUMNS = {
  name: '氏名',
  state: '状態',
  appliedAt: '申込日時',
  kind: '種別',
  category: 'カテゴリ',
  amount: '希望金額',
  email: 'メールアドレス',
  phone: '電話番号',
  idea: '企画内容',
  rank: 'ランク',
  note: 'メモ',
  sendCount: '送信回数',
  lastSentAt: '最終送信日時',
} as const;

/** シートで「未入力」を表す定型文（空欄と同じ扱い＝既存を消さない） */
const BLANK_SENTINELS = new Set([
  '',
  '-',
  'ー',
  '—',
  '未入力',
  '（未入力）',
  '(未入力)',
  'なし',
  '（なし）',
  '(なし)',
  '（企画・その他の相談事項の記入はありません）',
  '(企画・その他の相談事項の記入はありません)',
]);

/** シートの状態 → 管理画面の appointment_status。日程調整中は「触らない」 */
const STATE_TO_STATUS: Record<string, '予約済' | '実施' | undefined> = {
  日程調整中: undefined,
  面談予定あり: '予約済',
  面談済み: '実施',
};

/** 変更内容を履歴に書くときの項目名（短く） */
const FIELD_LABELS: Record<string, string> = {
  name: '氏名',
  category: 'カテゴリ',
  amount: '希望金額',
  idea: '企画内容',
  contact_note: 'メモ',
  last_contacted_at: '最終送信日時',
  rank: 'ランク',
  appointment_status: '状態',
};

export interface SheetParsedRow {
  /** シートの行番号（ヘッダーが1行目） */
  line: number;
  name: string;
  state: string;
  category: string;
  amount: string;
  idea: string;
  note: string;
  rank: string;
  /** 正規化済みメール（複数可） */
  emails: string[];
  /** 申込日時（JSTとして解釈したISO。読めなければ null） */
  appliedAtIso: string | null;
  lastSentAtIso: string | null;
}

export interface ParseResult {
  rows: SheetParsedRow[];
  /** メールが無くて飛ばした行数 */
  skippedNoEmail: number;
  /** 見出しに無かった列（あれば画面に出す） */
  missingHeaders: string[];
  /** 行番号つきの軽い警告（氏名が空など） */
  warnings: string[];
}

export interface ConsultBookingLite {
  id: string;
  email: string | null;
  name: string | null;
  category: string | null;
  amount: string | null;
  idea: string | null;
  contact_note: string | null;
  last_contacted_at: string | null;
  appointment_status: string | null;
  rank?: string | null;
}

export interface DiffResult {
  patch: Record<string, unknown>;
  /** 変更した項目の日本語名（履歴用） */
  changed: string[];
  /** 変えなかった項目とその理由（デバッグ用） */
  unchanged: string[];
}

/* ------------------------------------------------------------------ *
 * 純粋関数（DBにもNext.jsにも依存しない＝テストしやすい）
 * ------------------------------------------------------------------ */

/**
 * セルの前後の空白を落とす（`trim` は全角スペース U+3000 も落とす）。
 * 🔴 途中の空白・改行は変えない（企画内容の段落を壊さないため）。
 */
export function cleanCell(raw: string | null | undefined): string {
  return (raw ?? '').trim();
}

/** 空欄・定型文は '' にする（「（未入力）」等で既存を上書きしない） */
export function normalizeCell(raw: string | null | undefined): string {
  const text = cleanCell(raw);
  if (!text) return '';
  const compact = text.replace(/[\s\u3000]/g, '');
  return BLANK_SENTINELS.has(text) || BLANK_SENTINELS.has(compact) ? '' : text;
}

/** メールの正規化（小文字・空白除去）。メールでなければ null */
export function normalizeEmail(raw: string | null | undefined): string | null {
  const text = cleanCell(raw).toLowerCase().replace(/\s+/g, '').replace(/^<|>$/g, '');
  if (!text || !text.includes('@') || text.startsWith('@') || text.endsWith('@')) return null;
  return text;
}

/**
 * セルからメールを全部拾う（カンマ・読点・セミコロン・改行・スラッシュ区切り）。
 * 実際のシートに「a@x, b@y」の行があるため。
 */
export function splitEmails(raw: string | null | undefined): string[] {
  const text = cleanCell(raw);
  if (!text) return [];
  const parts = text.split(/[,、;；\n\r\/]+/);
  const out: string[] = [];
  for (const part of parts) {
    const email = normalizeEmail(part);
    if (email && !out.includes(email)) out.push(email);
  }
  return out;
}

/**
 * シートの日時文字列を ISO（UTC）にする。
 * 「2026-12-11 04:20」「2026/12/11 4:20」「2026-12-11T04:20:00+09:00」を受ける。
 * 🔴 時差の書いていない値は**日本時間**として読む（シートは日本で使っている）。
 */
export function parseSheetDateTime(raw: string | null | undefined): string | null {
  const text = cleanCell(raw);
  if (!text) return null;
  // すでにタイムゾーン付き（Z / +09:00）
  if (/[zZ]$|[+-]\d{2}:?\d{2}$/.test(text)) {
    const ms = Date.parse(text);
    return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
  }
  const m = text.match(
    /^(\d{4})[-/年](\d{1,2})[-/月](\d{1,2})日?(?:[ T]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/
  );
  if (!m) return null;
  const [, y, mo, d, h, mi, se] = m;
  const ms = Date.UTC(
    Number(y),
    Number(mo) - 1,
    Number(d),
    Number(h ?? 0) - 9,
    Number(mi ?? 0),
    Number(se ?? 0)
  );
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
}

/** 見出し行から「項目 → 列番号」を作る */
export function mapHeader(header: string[]): Record<string, number> {
  const index: Record<string, number> = {};
  header.forEach((cell, i) => {
    const text = cleanCell(cell).replace(/\s+/g, '');
    if (text && index[text] === undefined) index[text] = i;
  });
  return index;
}

/** シートの値（ヘッダー込み）を行に分解する */
export function parseSheetValues(values: string[][]): ParseResult {
  const warnings: string[] = [];
  const missingHeaders: string[] = [];
  if (!values.length) {
    return { rows: [], skippedNoEmail: 0, missingHeaders: Object.values(SHEET_COLUMNS), warnings: ['シートが空でした'] };
  }

  const header = mapHeader(values[0]);
  const col = (field: keyof typeof SHEET_COLUMNS): number | undefined => {
    const name = SHEET_COLUMNS[field];
    const i = header[name];
    if (i === undefined) {
      missingHeaders.push(name);
      return undefined;
    }
    return i;
  };
  const cName = col('name');
  const cState = col('state');
  const cApplied = col('appliedAt');
  const cCategory = col('category');
  const cAmount = col('amount');
  const cEmail = col('email');
  const cIdea = col('idea');
  const cRank = col('rank');
  const cNote = col('note');
  const cLastSent = col('lastSentAt');

  const pick = (row: string[], i: number | undefined): string =>
    i === undefined ? '' : cleanCell(row[i]);

  const rows: SheetParsedRow[] = [];
  let skippedNoEmail = 0;

  for (let r = 1; r < values.length; r += 1) {
    const row = values[r] ?? [];
    const line = r + 1;
    const emails = splitEmails(pick(row, cEmail));
    if (emails.length === 0) {
      // 完全な空行は黙って飛ばす。何か書いてある行だけ知らせる
      const hasSomething = row.some((cell) => cleanCell(cell) !== '');
      if (hasSomething) skippedNoEmail += 1;
      continue;
    }
    const name = cleanCell(pick(row, cName));
    if (!name) warnings.push(`${line}行目: 氏名が空です（メールで作成します）`);

    rows.push({
      line,
      name,
      state: cleanCell(pick(row, cState)),
      category: normalizeCell(pick(row, cCategory)),
      amount: normalizeCell(pick(row, cAmount)),
      idea: normalizeCell(pick(row, cIdea)),
      note: normalizeCell(pick(row, cNote)),
      rank: normalizeCell(pick(row, cRank)),
      emails,
      appliedAtIso: parseSheetDateTime(pick(row, cApplied)),
      lastSentAtIso: parseSheetDateTime(pick(row, cLastSent)),
    });
  }

  return { rows, skippedNoEmail, missingHeaders, warnings };
}

/** シートの状態を appointment_status に変換（触らないときは undefined） */
export function mapStateToStatus(state: string): '予約済' | '実施' | undefined {
  return STATE_TO_STATUS[cleanCell(state)];
}

/**
 * 1行ぶんの「反映したい値」を作る。空欄は入れない（＝既存を消さない）。
 */
export function desiredValues(row: SheetParsedRow): Record<string, string> {
  const desired: Record<string, string> = {};
  if (row.name) desired.name = row.name;
  if (row.category) desired.category = row.category;
  if (row.amount) desired.amount = row.amount;
  if (row.idea) desired.idea = row.idea;
  if (row.note) desired.contact_note = row.note;
  if (row.rank) desired.rank = row.rank;
  if (row.lastSentAtIso) desired.last_contacted_at = row.lastSentAtIso;
  const status = mapStateToStatus(row.state);
  if (status) desired.appointment_status = status;
  return desired;
}

/** 値を比べる（文字列は前後空白を無視、日時は時刻として比較） */
function sameValue(field: string, existing: unknown, next: string): boolean {
  if (existing === null || existing === undefined) return false;
  if (field === 'last_contacted_at') {
    const a = Date.parse(String(existing));
    const b = Date.parse(next);
    if (Number.isFinite(a) && Number.isFinite(b)) return a === b;
    return String(existing) === next;
  }
  return cleanCell(String(existing)) === cleanCell(next);
}

/**
 * 既存行との差分。値が同じ項目は patch に入れない（＝毎回の全件更新をしない）。
 * `rankAvailable=false` のときはランクを触らない（列が無いDBを壊さない）。
 */
export function diffBooking(
  existing: ConsultBookingLite,
  desired: Record<string, string>,
  options: { rankAvailable: boolean }
): DiffResult {
  const patch: Record<string, unknown> = {};
  const changed: string[] = [];
  const unchanged: string[] = [];

  for (const [field, next] of Object.entries(desired)) {
    if (field === 'rank' && !options.rankAvailable) {
      unchanged.push('ランク（列が未作成）');
      continue;
    }
    const current = (existing as unknown as Record<string, unknown>)[field];
    if (sameValue(field, current, next)) {
      unchanged.push(FIELD_LABELS[field] ?? field);
      continue;
    }
    patch[field] = next;
    changed.push(FIELD_LABELS[field] ?? field);
  }

  return { patch, changed, unchanged };
}

/** 履歴の1行に出す短い要約（長くしない） */
export function summarizeChanges(changed: string[]): string {
  if (changed.length === 0) return '';
  const head = changed.slice(0, 5);
  const rest = changed.length - head.length;
  return rest > 0 ? `${head.join('・')} ほか${rest}項目を更新` : `${head.join('・')}を更新`;
}

/* ------------------------------------------------------------------ *
 * DBまわり
 * ------------------------------------------------------------------ */

export interface SheetSyncErrorItem {
  /** シートの行番号 */
  line: number;
  message: string;
}

export interface SheetSyncResult {
  ok: boolean;
  /** 鍵が未設定 */
  skipped?: 'no_credentials';
  /** ランク列が無い（SQL未実行）。他の項目は反映済み */
  needsMigration?: boolean;
  /** シートのデータ行数（メールあり） */
  fetched: number;
  /** 新規作成した件数 */
  created: number;
  /** 更新した件数（1件でも変われば1） */
  updated: number;
  /** 変わらなかった件数 */
  unchanged: number;
  /** メールが無くて飛ばした行数 */
  skippedNoEmail: number;
  /** 行ごとの失敗（全体は止めない） */
  errors: SheetSyncErrorItem[];
  /** 実際に書き込まずに差分だけ出した */
  dryRun?: boolean;
  ranAt: string;
  /** 画面にそのまま出せる短い説明。失敗時は理由 */
  message: string;
  /** 失敗の種類（api_disabled / not_shared など） */
  reason?: string;
  /** Googleが返した短い理由（切り分け用・画面には出さない） */
  detail?: string;
}

function emptyResult(ranAt: string): SheetSyncResult {
  return {
    ok: true,
    fetched: 0,
    created: 0,
    updated: 0,
    unchanged: 0,
    skippedNoEmail: 0,
    errors: [],
    ranAt,
    message: '',
  };
}

interface RunOptions {
  /** true ならDBに書かない（差分の確認だけ） */
  dryRun?: boolean;
  /** 既存の申込を持っている場合に使う（テスト用） */
  client?: SupabaseClient;
  /** すでに読んだシートの値を使う（テスト用。指定時はSheets APIを呼ばない） */
  values?: string[][];
}

/**
 * 同期の本体。例外は投げず、結果オブジェクトで返す（cronが500で落ちないように）。
 */
export async function runConsultSheetSync(options: RunOptions = {}): Promise<SheetSyncResult> {
  const ranAt = new Date().toISOString();
  const dryRun = Boolean(options.dryRun);

  if (!isSheetsConfigured() && !options.values) {
    return {
      ...emptyResult(ranAt),
      skipped: 'no_credentials',
      message: 'GOOGLE_SA_JSON が未設定のため、シートは読み込んでいません（サイトへの影響はありません）',
    };
  }

  // 1) シートを読む（読み取り専用）
  let values: string[][];
  try {
    values = options.values ?? (await readConsultSheetValues()).values;
  } catch (e) {
    const isSheetError = e instanceof SheetError;
    const message = e instanceof Error ? e.message : String(e);
    console.error('[consult-sheet-sync] シートの読み取りに失敗:', message);
    return {
      ...emptyResult(ranAt),
      ok: false,
      message,
      ...(isSheetError
        ? { reason: (e as SheetError).code, detail: (e as SheetError).detail }
        : {}),
    };
  }

  const parsed = parseSheetValues(values);
  const result = emptyResult(ranAt);
  result.fetched = parsed.rows.length;
  result.skippedNoEmail = parsed.skippedNoEmail;
  result.errors = parsed.warnings.map((w) => {
    const m = w.match(/^(\d+)行目:\s*(.*)$/);
    return { line: m ? Number(m[1]) : 0, message: m ? m[2] : w };
  });

  if (parsed.missingHeaders.length > 0) {
    return {
      ...result,
      ok: false,
      message: `シートの見出しに次の列が見つかりません: ${parsed.missingHeaders.join('、')}`,
      reason: 'header_mismatch',
    };
  }

  let supabase: SupabaseClient;
  try {
    supabase = options.client ?? getSupabaseAdmin();
  } catch (e) {
    return {
      ...result,
      ok: false,
      message: e instanceof Error ? e.message : 'DBに接続できません',
      reason: 'db_unavailable',
    };
  }

  // 2) 既存の申込を読む（少なくとも直近の全件）
  const { data: existingRows, error: readError } = await supabase
    .from('consult_bookings')
    .select('id, email, name, category, amount, idea, contact_note, last_contacted_at, appointment_status, rank')
    .order('created_at', { ascending: false })
    .limit(5000);

  let rankAvailable = true;
  let rows = existingRows as ConsultBookingLite[] | null;

  if (readError) {
    // ランク列がまだ無いDB（SQL未実行）でも同期を止めない
    if (isMissingRankColumn(readError)) {
      rankAvailable = false;
      const retry = await supabase
        .from('consult_bookings')
        .select('id, email, name, category, amount, idea, contact_note, last_contacted_at, appointment_status')
        .order('created_at', { ascending: false })
        .limit(5000);
      if (retry.error) {
        return { ...result, ok: false, message: retry.error.message, reason: 'db_read_failed' };
      }
      rows = retry.data as ConsultBookingLite[];
    } else if (isMissingTable(readError)) {
      return {
        ...result,
        ok: false,
        needsMigration: true,
        message: '保存先テーブル（consult_bookings）が未作成です',
        reason: 'db_missing_table',
      };
    } else {
      console.error('[consult-sheet-sync] consult_bookings の取得に失敗:', readError.message);
      return { ...result, ok: false, message: readError.message, reason: 'db_read_failed' };
    }
  }

  if (!rankAvailable) result.needsMigration = true;

  // 3) メール → 申込 の索引（新しい順なので、最初に当たった行が最新）
  const byEmail = new Map<string, ConsultBookingLite>();
  for (const row of rows ?? []) {
    for (const email of splitEmails(row.email)) {
      if (!byEmail.has(email)) byEmail.set(email, row);
    }
  }

  // 4) シートの行を「申込1件につき1つ」にまとめる（後ろの行が優先＝シートの並びが正）
  interface Target {
    row: SheetParsedRow;
    existing: ConsultBookingLite | null;
  }
  const targets = new Map<string, Target>();
  const order: string[] = [];

  for (const row of parsed.rows) {
    const hit = row.emails.map((email) => byEmail.get(email)).find(Boolean) ?? null;
    const key = hit ? `id:${hit.id}` : `new:${row.emails[0]}`;
    if (!targets.has(key)) order.push(key);
    targets.set(key, { row, existing: hit });
  }

  // 5) 1行ずつ反映（失敗しても次へ）
  for (const key of order) {
    const target = targets.get(key)!;
    const { row, existing } = target;
    try {
      const desired = desiredValues(row);

      if (!existing) {
        // 新規作成（source で入口が分かるようにする）
        result.created += 1;
        if (dryRun) continue;
        const primaryEmail = row.emails[0];
        const { data: inserted, error } = await supabase
          .from('consult_bookings')
          .insert({
            name: row.name || primaryEmail.split('@')[0],
            email: primaryEmail,
            status: 'これから挑戦したい',
            idea: row.idea || '',
            amount: row.amount || '',
            category: row.category || null,
            contact_note: row.note || null,
            last_contacted_at: row.lastSentAtIso,
            appointment_status: mapStateToStatus(row.state) ?? null,
            source: SHEET_SOURCE,
            created_at: row.appliedAtIso ?? new Date().toISOString(),
            ...(rankAvailable ? { rank: row.rank || null } : {}),
          })
          .select('id')
          .limit(1);

        if (error) {
          result.created -= 1;
          if (isMissingRankColumn(error)) {
            rankAvailable = false;
            result.needsMigration = true;
            const retry = await supabase
              .from('consult_bookings')
              .insert({
                name: row.name || primaryEmail.split('@')[0],
                email: primaryEmail,
                status: 'これから挑戦したい',
                idea: row.idea || '',
                amount: row.amount || '',
                category: row.category || null,
                contact_note: row.note || null,
                last_contacted_at: row.lastSentAtIso,
                appointment_status: mapStateToStatus(row.state) ?? null,
                source: SHEET_SOURCE,
                created_at: row.appliedAtIso ?? new Date().toISOString(),
              })
              .select('id')
              .limit(1);
            if (retry.error) {
              result.errors.push({ line: row.line, message: retry.error.message });
              continue;
            }
            result.created += 1;
            const newId = (retry.data?.[0] as { id?: string } | undefined)?.id;
            if (newId) {
              await appendConsultHistory(
                {
                  bookingId: newId,
                  kind: 'sync',
                  title: 'スプレッドシートから追加',
                  detail: [`${SHEET_COLUMNS.state}: ${row.state || '—'}`, `入口: ${SHEET_SOURCE}`].join(' / '),
                  actor: 'シート同期',
                },
                options.client
              );
            }
            continue;
          }
          result.errors.push({ line: row.line, message: error.message });
          continue;
        }

        const newId = (inserted?.[0] as { id?: string } | undefined)?.id;
        if (newId) {
          await appendConsultHistory(
            {
              bookingId: newId,
              kind: 'sync',
              title: 'スプレッドシートから追加',
              detail: [`${SHEET_COLUMNS.state}: ${row.state || '—'}`, `入口: ${SHEET_SOURCE}`].join(' / '),
              actor: 'シート同期',
            },
            options.client
          );
        }
        continue;
      }

      const diff = diffBooking(existing, desired, { rankAvailable });
      if (diff.changed.length === 0) {
        result.unchanged += 1;
        continue;
      }

      result.updated += 1;
      if (dryRun) continue;

      // 🔴 consult_bookings に updated_at は無い（列を増やさない方針）。触るのは差分の項目だけ
      const { error } = await supabase
        .from('consult_bookings')
        .update(diff.patch)
        .eq('id', existing.id);

      if (error) {
        result.updated -= 1;
        if (isMissingRankColumn(error) && 'rank' in diff.patch) {
          rankAvailable = false;
          result.needsMigration = true;
          delete diff.patch.rank;
          const retry = await supabase.from('consult_bookings').update(diff.patch).eq('id', existing.id);
          if (retry.error) {
            result.errors.push({ line: row.line, message: retry.error.message });
            continue;
          }
          diff.changed = diff.changed.filter((label) => label !== 'ランク');
          result.updated += 1;
        } else {
          result.errors.push({ line: row.line, message: error.message });
          continue;
        }
      }

      // 値が変わった行だけ履歴を1行足す（毎回全件に作らない）
      await appendConsultHistory(
        {
          bookingId: existing.id,
          kind: 'sync',
          title: 'スプレッドシートから同期',
          detail: summarizeChanges(diff.changed),
          actor: 'シート同期',
        },
        options.client
      );
    } catch (e) {
      result.errors.push({
        line: row.line,
        message: e instanceof Error ? e.message : String(e),
      });
    }
  }

  const parts: string[] = [];
  if (result.created) parts.push(`新規${result.created}件`);
  if (result.updated) parts.push(`更新${result.updated}件`);
  if (!result.created && !result.updated) parts.push('変更なし');
  if (result.unchanged) parts.push(`変更なし${result.unchanged}件`);
  if (result.skippedNoEmail) parts.push(`メールなし${result.skippedNoEmail}行`);
  if (result.errors.length) parts.push(`エラー${result.errors.length}件`);
  result.message = `${dryRun ? '（確認のみ）' : ''}シート${result.fetched}行を読み、${parts.join('・')}`;
  if (result.needsMigration) {
    result.message += '。※ランク列がまだ無いため、ランクだけ反映していません（SQL未実行）';
  }
  return result;
}

/* ------------------------------------------------------------------ *
 * 実行結果の記録（管理画面の「最終同期」表示用）
 * ------------------------------------------------------------------ */

export interface SheetSyncRun {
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

/** 直近の実行結果（テーブルが無ければ null） */
export async function getLastSheetSyncRun(
  client?: SupabaseClient
): Promise<SheetSyncRun | null> {
  try {
    const supabase = client ?? getSupabaseAdmin();
    const { data, error } = await supabase
      .from('sheet_sync_runs')
      .select('ran_at, ok, triggered_by, fetched, created, updated, unchanged, error_count, message, reason')
      .order('ran_at', { ascending: false })
      .limit(1);
    if (error) {
      if (isMissingTable(error)) return null;
      console.warn('[consult-sheet-sync] sheet_sync_runs を読めません:', error.message);
      return null;
    }
    return ((data ?? [])[0] as SheetSyncRun | undefined) ?? null;
  } catch {
    return null;
  }
}

/** 実行結果を残す（失敗しても同期の結果は変えない） */
export async function recordSheetSyncRun(
  result: SheetSyncResult,
  trigger: 'cron' | 'manual',
  client?: SupabaseClient
): Promise<void> {
  if (result.skipped) return;
  try {
    const supabase = client ?? getSupabaseAdmin();
    const { error } = await supabase.from('sheet_sync_runs').insert({
      ran_at: result.ranAt,
      ok: result.ok,
      triggered_by: trigger,
      fetched: result.fetched,
      created: result.created,
      updated: result.updated,
      unchanged: result.unchanged,
      error_count: result.errors.length,
      message: result.message,
      reason: result.reason ?? null,
    });
    if (error && !isMissingTable(error)) {
      console.warn('[consult-sheet-sync] 実行結果を残せません:', error.message);
    }
  } catch (e) {
    console.warn('[consult-sheet-sync] 実行結果の保存に失敗:', e);
  }
}

/* ------------------------------------------------------------------ *
 * エラー判定
 * ------------------------------------------------------------------ */

function isMissingTable(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  if (error.code === '42P01' || error.code === 'PGRST205') return true;
  const m = (error.message || '').toLowerCase();
  return m.includes('does not exist') || m.includes('could not find the table');
}

function isMissingRankColumn(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  const m = (error.message || '').toLowerCase();
  if (!/rank/.test(m)) return false;
  return (
    error.code === '42703' ||
    error.code === 'PGRST204' ||
    /column|does not exist|could not find|schema cache/.test(m)
  );
}

/** 管理画面に出すため、シートIDが設定済みか */
export function sheetSyncTarget(): { spreadsheetId: string; configured: boolean } {
  return { spreadsheetId: getConsultSheetId(), configured: isSheetsConfigured() };
}
