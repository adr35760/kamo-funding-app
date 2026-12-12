/**
 * 個別相談ダッシュボードの集計（DBにもNext.jsにも依存しない純粋関数）。
 *
 * 2026-12-06 t iku依頼「個別相談ダッシュボードを作って」。
 * 管理画面 `/admin` の「ダッシュボード」タブが使う。
 *
 * 🔴 指標の定義（画面の数字はすべてこの定義に従う。変えるときはここも直す）
 *   - 申込（＝診断）      … consult_bookings.created_at が対象月に入っている件数
 *   - 予約               … 申込のうち booked_at がある、またはカレンダーの実予約
 *                          （appointment_bookings.matched_consult_id が一致・status が
 *                          cancelled 以外）がある件数。**実予約の正はカレンダー側**
 *   - 実施               … implemented_at がある、または appointment_status = '実施'
 *   - キャンセル          … appointment_status = 'キャンセル'
 *   - 月次推移            … 申込月ごとの「その月に申し込んだ人がどうなったか」（コホート）
 *   - 実施率             … 実施 ÷ 予約（予約に至らなかった人は分母に入れない）
 *   - 予約率             … 予約 ÷ 申込
 *   - 申込→実施          … 実施 ÷ 申込
 *
 *   🔴 予約の「クリック（booked_at）」と「実予約（カレンダー）」は別物。
 *      予約は「どちらかがあれば予約」として数える（取りこぼさないため）。
 *      実予約だけを見たいときは appointmentsAvailable を見る。
 *
 *   🔴 成約（2026-12-06 追加）の定義は**この1か所だけ**。画面の数字はここに従う。
 *      ・成約＝ consult_bookings.contract_status = '成約' の行
 *      ・金額＝ その行の contract_amount（円・税込）の合計
 *      ・成約日＝ contracted_at。**月に計上するのは成約日（contracted_at）がその月のもの**。
 *        申込月（created_at）ではない。11月に申し込んで12月に成約した案件は12月に数える。
 *        （申込・予約・実施の3段は「その月に申し込んだ人がどうなったか」のコホート。
 *          成約だけは売上として月に紐づけたいので成約日基準。ファネルに併記して明示する）
 *      ・種別＝ contract_type（スポット／フル／ENT）。成約以外は種別に数えない。
 *      ・失注＝ contract_status = '失注'。件数だけ出し、金額には入れない。
 *      ・成約日が未入力の成約は、どの月にも計上されない（画面に「成約日なし」として出す）。
 *   🔴 成約の記録列が無いDB（SQL未実行）では contracts.available=false。
 *      targets の成約3指標は measured=false になり画面は「未計測」と出す（0 と混同させない）。
 *
 *   🔴 読めなかったときに 0 を返さない。「0件」と「障害」を混同すると判断を誤る。
 *      呼び出し側（API）は available=false を返し、画面は数字を出さずに注記だけ出す。
 *
 *   🔴 PII（氏名・メール・相談内容）はこのモジュールに渡さない・返さない。
 *      集計に必要な列だけを API が select する。
 */

const JST_OFFSET_MS = 9 * 60 * 60 * 1000;

/** 集計に使う列だけ（PII は含めない） */
export interface ConsultBookingRow {
  id: string;
  created_at: string;
  booked_at: string | null;
  source: string | null;
  status: string | null;
  amount: string | null;
  age: number | null;
  gender: string | null;
  appointment_status: string | null;
  implemented_at: string | null;
  /** 成約の記録（2026-12-06〜。SQL未実行のDBでは列ごと存在しない＝undefined） */
  contract_status?: string | null;
  contract_type?: string | null;
  contract_amount?: number | string | null;
  contracted_at?: string | null;
}

export interface AppointmentRow {
  matched_consult_id: string | null;
  start_at: string | null;
  status: string | null;
  /** 2026-12-08 追加: 「今後7日」で予約以外（空き枠・個人予定）を除くための判定用 */
  summary?: string | null;
  attendee_emails?: string[] | null;
}

export interface InquiryRow {
  kind: string | null;
  created_at: string;
}

/**
 * トップ・LPの診断フォーム（consult_requests）。ファネル外の参考値。
 * 🔴 2026-12-07〜 トップ／LPの申込は consult_bookings にも入る。
 *    呼び出し側（API）が「consult_bookings に同じメールがある行」を除いて渡す。
 *    PII（メール）はこのモジュールに渡さない＝突合はAPI側で行う。
 */
export interface ConsultRequestRow {
  source: string | null;
  created_at: string;
}

export interface Distribution {
  key: string;
  label: string;
  count: number;
  /** 全体に対する割合（小数1桁） */
  percent: number;
}

export interface FunnelCounts {
  applications: number;
  booked: number;
  implemented: number;
  cancelled: number;
}

export interface MonthPoint extends FunnelCounts {
  key: string;
  label: string;
  year: number;
  month: number;
  isCurrent: boolean;
}

export interface UpcomingSlot {
  /** JST の HH:mm */
  time: string;
  /** カレンダー上「仮」の予定 */
  tentative: boolean;
}

export interface UpcomingDay {
  /** JST の M/D */
  dateLabel: string;
  weekday: string;
  count: number;
  slots: UpcomingSlot[];
}

export interface TargetRow {
  key: 'applications' | 'booked' | 'implemented' | 'spot' | 'full' | 'ent';
  label: string;
  /** 実績。未計測の指標は null（0 ではない） */
  actual: number | null;
  target: number;
  measured: boolean;
}

/** 成約の種別ごとの件数と金額 */
export interface ContractTypeRow {
  key: 'スポット' | 'フル' | 'ENT' | 'unknown';
  label: string;
  count: number;
  /** 円・税込。金額が未入力のものは含めない */
  amount: number;
}

/** 1か月ぶんの成約（成約日基準） */
export interface ContractMonth {
  /** 成約件数（contract_status='成約' かつ 成約日がその月） */
  count: number;
  /** 成約金額の合計（円・税込） */
  amount: number;
  /** 失注件数 */
  lost: number;
  /** 保留件数 */
  hold: number;
  /** 成約日が未入力で、どの月にも計上できなかった成約 */
  undated: number;
  /** 種別ごとの内訳（成約のみ） */
  byType: ContractTypeRow[];
}

export interface ConsultDashboardData {
  ok: true;
  /** 集計できたか。false のとき数字は出さない（0件と区別する） */
  available: boolean;
  generatedAt: string;
  /** 対象月（JST） */
  month: { key: string; label: string; dayOfMonth: number; daysInMonth: number };
  calendarConfigured: boolean;
  appointmentsAvailable: boolean;
  /** 画面に出す注意（未接続・未作成・打ち切りなど） */
  notices: string[];
  funnel: FunnelCounts;
  previous: {
    key: string;
    label: string;
    /** 前月の1日〜同じ日まで（今月が見込み中のため、比較はこちらを主に見る） */
    samePeriod: FunnelCounts;
    /** 前月の全期間 */
    full: FunnelCounts;
  };
  /** 対象月の暫定KPI。未設定の月は null */
  targets: { label: string; rows: TargetRow[] } | null;
  /** 成約（成約日基準）。available=false は記録列が無い＝SQL未実行 */
  contracts: {
    available: boolean;
    month: ContractMonth;
    /** 前月の1日〜同じ日まで */
    previousSame: { count: number; amount: number };
    /** 前月の全期間 */
    previousFull: { count: number; amount: number };
  };
  monthly: MonthPoint[];
  sources: Distribution[];
  /** トップ・LPの診断フォーム（別テーブル）。取得できなければ null */
  otherSources: Distribution[] | null;
  otherTotal: number | null;
  amounts: Distribution[];
  statuses: Distribution[];
  ages: Distribution[];
  genders: Distribution[];
  upcoming: UpcomingDay[];
  upcomingTotal: number;
  cancelledThisMonth: number;
  /** 予約したのに実施記録がない（フォロー漏れ候補） */
  followUp: { total: number; past: number; unknownDate: number };
  inquiries: { thisMonth: number; byKind: Distribution[] } | null;
}

/* ------------------------------------------------------------------ *
 * 暫定KPI（2026-12 t iku）
 *   診断30・予約20・実施15・スポット5・フル3・ENT2
 *   → 成約3指標は成約日基準の件数（contracts.month.byType）。
 *      記録列が無いDB（SQL未実行）だけ measured=false（画面は「未計測」）
 *   月が変わったら目標が無い状態（targets=null）になる。古い目標を出し続けない。
 * ------------------------------------------------------------------ */
const MONTHLY_TARGETS: Record<string, { label: string; values: Record<string, number> }> = {
  '2026-12': {
    label: '2026年12月の暫定KPI',
    values: { applications: 30, booked: 20, implemented: 15, spot: 5, full: 3, ent: 2 },
  },
};

const TARGET_LABELS: { key: TargetRow['key']; label: string }[] = [
  { key: 'applications', label: '診断（申込）' },
  { key: 'booked', label: '予約' },
  { key: 'implemented', label: '実施' },
  { key: 'spot', label: '成約：スポット' },
  { key: 'full', label: '成約：フル' },
  { key: 'ent', label: '成約：ENT' },
];

/** 成約の種別（画面の選択肢と同じ。変えるときは API の検証と揃える） */
const CONTRACT_TYPES = ['スポット', 'フル', 'ENT'] as const;


const SOURCE_LABELS: Record<string, string> = {
  consult: '/consult 診断',
  'top-lp': 'トップページ',
  lp: '/lp',
  'seminar-info': '/seminar-info',
  seminar: 'セミナー',
  'real-seminar': 'リアルセミナー',
  direct: '直接',
  sheet: 'スプレッドシート',
};

const WEEKDAYS = ['日', '月', '火', '水', '木', '金', '土'];

/* ------------------------------------------------------------------ *
 * 日時（すべて Asia/Tokyo 基準。サーバーは UTC で動く）
 * ------------------------------------------------------------------ */

/** JST の年月日時分に分解する（JST は夏時間なし＝+9時間固定で安全） */
function jstParts(iso: string | null | undefined) {
  if (!iso) return null;
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return null;
  const d = new Date(ms + JST_OFFSET_MS);
  return {
    ms,
    year: d.getUTCFullYear(),
    month: d.getUTCMonth() + 1,
    day: d.getUTCDate(),
    hour: d.getUTCHours(),
    minute: d.getUTCMinutes(),
    weekday: d.getUTCDay(),
  };
}

/** JST の月初のエポックms */
function jstMonthStart(year: number, month: number): number {
  return Date.UTC(year, month - 1, 1) - JST_OFFSET_MS;
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** JST の翌月初のエポックms */
function nextMonthStart(year: number, month: number): number {
  const n = shiftMonth(year, month, 1);
  return jstMonthStart(n.year, n.month);
}

function monthKey(year: number, month: number): string {
  return `${year}-${String(month).padStart(2, '0')}`;
}

function shiftMonth(year: number, month: number, diff: number) {
  const d = new Date(Date.UTC(year, month - 1 + diff, 1));
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1 };
}

/** JST の M/D */
function md(parts: { month: number; day: number }): string {
  return `${parts.month}/${parts.day}`;
}

function hhmm(parts: { hour: number; minute: number }): string {
  return `${String(parts.hour).padStart(2, '0')}:${String(parts.minute).padStart(2, '0')}`;
}

/* ------------------------------------------------------------------ *
 * 分類
 * ------------------------------------------------------------------ */

/** 申込（予約前アンケート）の source 表示名 */
export function sourceLabel(source: string | null | undefined): string {
  const key = (source ?? '').trim();
  if (!key) return '不明';
  return SOURCE_LABELS[key] ?? key;
}

/**
 * 希望金額の自由記入を金額帯に丸める。
 * 「100万円」「300万〜500万円」「5000万円」「1億円」「未定」などを想定。
 * 数字が1つも取れなければ unknown。
 */
export function amountBandKey(raw: string | null | undefined): string {
  const text = (raw ?? '').replace(/,/g, '').trim();
  if (!text) return 'unknown';
  // 「1億2000万」のような複合は先頭の「億」を優先して読む
  const oku = text.match(/(\d+(?:\.\d+)?)\s*億/);
  const man = text.match(/(\d+(?:\.\d+)?)\s*万/);
  let yen: number | null = null;
  if (oku) {
    yen = Number(oku[1]) * 100_000_000;
    // 億の直後に「万」が続く場合（1億2,000万）は足す
    const rest = text.slice((oku.index ?? 0) + oku[0].length);
    const restMan = rest.match(/^(\d+(?:\.\d+)?)\s*万/);
    if (restMan) yen += Number(restMan[1]) * 10_000;
  } else if (man) {
    yen = Number(man[1]) * 10_000;
  } else {
    const plain = text.match(/(\d+(?:\.\d+)?)/);
    if (plain) yen = Number(plain[1]);
  }
  if (yen === null || !Number.isFinite(yen) || yen <= 0) return 'unknown';
  if (yen < 1_000_000) return 'under100';
  if (yen < 3_000_000) return '100to300';
  if (yen < 5_000_000) return '300to500';
  if (yen < 10_000_000) return '500to1000';
  return 'over1000';
}

const AMOUNT_BANDS: { key: string; label: string }[] = [
  { key: 'under100', label: '100万円未満' },
  { key: '100to300', label: '100〜300万円' },
  { key: '300to500', label: '300〜500万円' },
  { key: '500to1000', label: '500〜1,000万円' },
  { key: 'over1000', label: '1,000万円以上' },
  { key: 'unknown', label: '未入力／不明' },
];

function ageBandKey(age: number | null | undefined): string {
  if (age === null || age === undefined || !Number.isFinite(age)) return 'unknown';
  if (age < 20) return '10';
  if (age < 30) return '20';
  if (age < 40) return '30';
  if (age < 50) return '40';
  if (age < 60) return '50';
  return '60';
}

const AGE_BANDS: { key: string; label: string }[] = [
  { key: '10', label: '10代' },
  { key: '20', label: '20代' },
  { key: '30', label: '30代' },
  { key: '40', label: '40代' },
  { key: '50', label: '50代' },
  { key: '60', label: '60代以上' },
  { key: 'unknown', label: '未入力' },
];

const GENDER_KEYS: { key: string; label: string }[] = [
  { key: '女性', label: '女性' },
  { key: '男性', label: '男性' },
  { key: 'その他', label: 'その他' },
  { key: 'unknown', label: '未入力' },
];

const STATUS_KEYS: { key: string; label: string }[] = [
  { key: 'これから挑戦したい', label: 'これから挑戦したい' },
  { key: '実施中', label: '実施中' },
  { key: 'unknown', label: '未設定' },
];

/** 予約とみなすか（booked_at のクリック or キャンセルされていない実予約） */
function isBooked(row: ConsultBookingRow, liveAppointment: boolean): boolean {
  return Boolean(row.booked_at) || liveAppointment;
}

/** 実施とみなすか */
function isImplemented(row: ConsultBookingRow): boolean {
  return Boolean(row.implemented_at) || row.appointment_status === '実施';
}

function isCancelled(row: ConsultBookingRow): boolean {
  return row.appointment_status === 'キャンセル';
}

function distFromCounts(
  counts: Map<string, number>,
  keys: { key: string; label: string }[]
): Distribution[] {
  let total = 0;
  counts.forEach((count) => {
    total += count;
  });
  return keys.map(({ key, label }) => {
    const count = counts.get(key) ?? 0;
    return { key, label, count, percent: percentOf(count, total) };
  });
}

function percentOf(count: number, total: number): number {
  if (total <= 0) return 0;
  return Math.round((count / total) * 1000) / 10;
}

/* ------------------------------------------------------------------ *
 * 本体
 * ------------------------------------------------------------------ */

export interface BuildInput {
  bookings: ConsultBookingRow[];
  /** カレンダーの予約（matched_consult_id が入っている行だけ） */
  appointments: AppointmentRow[];
  /** 今後7日の予定（PIIなしで取得したもの） */
  upcoming: AppointmentRow[];
  inquiries: InquiryRow[] | null;
  consultationRequests: ConsultRequestRow[] | null;
  now?: Date;
  calendarConfigured: boolean;
  appointmentsAvailable: boolean;
  /** 成約の記録列が読めたか（SQL未実行のDBでは false） */
  contractsAvailable?: boolean;
  /** 取得件数が上限に達した（＝集計が一部だけ） */
  truncated?: boolean;
  extraNotices?: string[];
}

export function buildConsultDashboard(input: BuildInput): ConsultDashboardData {
  const now = input.now ?? new Date();
  const nowMs = now.getTime();
  const nowParts = jstParts(now.toISOString())!;
  const cur = { year: nowParts.year, month: nowParts.month };
  const prev = shiftMonth(cur.year, cur.month, -1);
  const curStart = jstMonthStart(cur.year, cur.month);
  const curEnd = nextMonthStart(cur.year, cur.month);
  const prevStart = jstMonthStart(prev.year, prev.month);
  // 前月の「同じ日まで」（今月が7日なら前月1〜7日）。前月末を超えないよう丸める
  const samePeriodEnd = Math.min(
    prevStart + nowParts.day * 24 * 60 * 60 * 1000,
    curStart
  );

  /* 実予約（consult ごとに1つに絞る。cancelled は「予約あり」に数えない） */
  const liveAppointmentByConsult = new Map<string, { startMs: number | null; status: string }>();
  for (const a of input.appointments) {
    const id = (a.matched_consult_id ?? '').trim();
    if (!id) continue;
    const status = (a.status ?? 'confirmed').toLowerCase();
    const startMs = a.start_at ? Date.parse(a.start_at) : NaN;
    const prevRow = liveAppointmentByConsult.get(id);
    // cancelled 以外を優先。同じ強さならより遅い予定を採る（再調整後の予定）
    const better =
      !prevRow ||
      (prevRow.status === 'cancelled' && status !== 'cancelled') ||
      (prevRow.status === status &&
        Number.isFinite(startMs) &&
        (prevRow.startMs === null || startMs > prevRow.startMs));
    if (better) {
      liveAppointmentByConsult.set(id, {
        startMs: Number.isFinite(startMs) ? startMs : null,
        status,
      });
    }
  }

  const rows = input.bookings;
  const rowsInMonth = rows.filter((r) => {
    const p = jstParts(r.created_at);
    if (!p) return false;
    return p.ms >= curStart && p.ms < curEnd;
  });
  const rowsInPrevSame = rows.filter((r) => {
    const p = jstParts(r.created_at);
    if (!p) return false;
    return p.ms >= prevStart && p.ms < samePeriodEnd;
  });
  const rowsInPrevFull = rows.filter((r) => {
    const p = jstParts(r.created_at);
    if (!p) return false;
    return p.ms >= prevStart && p.ms < curStart;
  });

  const liveFor = (r: ConsultBookingRow) => {
    const a = liveAppointmentByConsult.get(r.id);
    return Boolean(a && a.status !== 'cancelled');
  };

  const countFunnel = (list: ConsultBookingRow[]): FunnelCounts => ({
    applications: list.length,
    booked: list.filter((r) => isBooked(r, liveFor(r))).length,
    implemented: list.filter((r) => isImplemented(r)).length,
    cancelled: list.filter((r) => isCancelled(r)).length,
  });

  const funnel = countFunnel(rowsInMonth);

  /* 月次推移（今月を含む直近12か月） */
  const monthly: MonthPoint[] = [];
  for (let i = 11; i >= 0; i -= 1) {
    const m = shiftMonth(cur.year, cur.month, -i);
    const start = jstMonthStart(m.year, m.month);
    const end = nextMonthStart(m.year, m.month);
    const inMonth = rows.filter((r) => {
      const p = jstParts(r.created_at);
      return p ? p.ms >= start && p.ms < end : false;
    });
    const c = countFunnel(inMonth);
    monthly.push({
      key: monthKey(m.year, m.month),
      label: `${m.month}月`,
      year: m.year,
      month: m.month,
      isCurrent: i === 0,
      ...c,
    });
  }

  /* 内訳（今月の申込が対象） */
  const countBy = <T,>(list: T[], key: (v: T) => string) => {
    const m = new Map<string, number>();
    for (const item of list) {
      const k = key(item);
      m.set(k, (m.get(k) ?? 0) + 1);
    }
    return m;
  };

  const sourceCounts = countBy(rowsInMonth, (r) => (r.source ?? '').trim() || 'unknown');
  const sourceKeys = Array.from(sourceCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([key]) => ({ key, label: key === 'unknown' ? '不明' : sourceLabel(key) }));
  const sources = distFromCounts(sourceCounts, sourceKeys);

  const amounts = distFromCounts(countBy(rowsInMonth, (r) => amountBandKey(r.amount)), AMOUNT_BANDS);
  const statuses = distFromCounts(
    countBy(rowsInMonth, (r) => {
      const s = (r.status ?? '').trim();
      return s === '' ? 'unknown' : s;
    }),
    STATUS_KEYS
  );
  const ages = distFromCounts(countBy(rowsInMonth, (r) => ageBandKey(r.age)), AGE_BANDS);
  const genders = distFromCounts(
    countBy(rowsInMonth, (r) => {
      const g = (r.gender ?? '').trim();
      return g === '' ? 'unknown' : g;
    }),
    GENDER_KEYS
  );

  /* トップ・LPの診断フォーム（参考値。ファネルには入れない） */
  let otherSources: Distribution[] | null = null;
  let otherTotal: number | null = null;
  if (input.consultationRequests) {
    const reqs = input.consultationRequests.filter((r) => {
      const p = jstParts(r.created_at);
      return p ? p.ms >= curStart && p.ms < curEnd : false;
    });
    otherTotal = reqs.length;
    const c = countBy(reqs, (r) => (r.source ?? '').trim() || 'unknown');
    const keys = Array.from(c.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([key]) => ({ key, label: key === 'unknown' ? '不明' : sourceLabel(key) }));
    otherSources = distFromCounts(c, keys);
  }

  /* お問い合わせ（/contact） */
  let inquiries: ConsultDashboardData['inquiries'] = null;
  if (input.inquiries) {
    const inMonth = input.inquiries.filter((r) => {
      const p = jstParts(r.created_at);
      return p ? p.ms >= curStart && p.ms < curEnd : false;
    });
    const c = countBy(inMonth, (r) => (r.kind ?? '').trim() || 'unknown');
    const keys = Array.from(c.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([key]) => ({ key, label: key === 'unknown' ? '種類なし' : key }));
    inquiries = { thisMonth: inMonth.length, byKind: distFromCounts(c, keys) };
  }

  /* 今後7日の予定（JST。時刻と件数だけ＝PIIなし） */
  const upcomingEnd = nowMs + 7 * 24 * 60 * 60 * 1000;
  const upcomingMap = new Map<string, UpcomingDay>();
  const upcomingRows = input.upcoming
    .filter((a) => {
      if (!a.start_at) return false;
      if ((a.status ?? '').toLowerCase() === 'cancelled') return false;
      const ms = Date.parse(a.start_at);
      return Number.isFinite(ms) && ms >= nowMs && ms < upcomingEnd;
    })
    .sort((a, b) => Date.parse(a.start_at!) - Date.parse(b.start_at!));

  for (const a of upcomingRows) {
    const p = jstParts(a.start_at)!;
    const key = `${p.year}-${p.month}-${p.day}`;
    const day = upcomingMap.get(key) ?? {
      dateLabel: md(p),
      weekday: WEEKDAYS[p.weekday],
      count: 0,
      slots: [],
    };
    day.count += 1;
    day.slots.push({ time: hhmm(p), tentative: (a.status ?? '').toLowerCase() === 'tentative' });
    upcomingMap.set(key, day);
  }
  const upcoming = Array.from(upcomingMap.values());

  /* 予約したのに実施記録がない（フォロー漏れ候補）
     - 予定が未来のものは除く（まだ来ていないだけ）
     - カレンダーに予定が無い（クリックだけ）ものは「予定日不明」として別に数える */
  let followPast = 0;
  let followUnknown = 0;
  for (const r of rows) {
    if (!isBooked(r, liveFor(r))) continue;
    if (isImplemented(r) || isCancelled(r)) continue;
    const appt = liveAppointmentByConsult.get(r.id);
    if (appt && appt.startMs !== null && appt.startMs >= nowMs) continue;
    if (appt && appt.startMs !== null) followPast += 1;
    else followUnknown += 1;
  }
  const followUp = {
    total: followPast + followUnknown,
    past: followPast,
    unknownDate: followUnknown,
  };

  /* 成約（成約日基準）。
     contract_status='成約' の行だけを数える。金額は contract_amount の合計。
     成約日（contracted_at）がその月のものを計上し、未入力は undated に分ける。 */
  const contractsAvailable = input.contractsAvailable !== false;
  const contractMonth = (list: ConsultBookingRow[]): ContractMonth => {
    const typeCounts = new Map<string, { count: number; amount: number }>();
    let count = 0;
    let amount = 0;
    let lost = 0;
    let hold = 0;
    let undated = 0;
    for (const r of list) {
      const status = (r.contract_status ?? '').trim();
      if (status === '失注') {
        lost += 1;
        continue;
      }
      if (status === '保留') {
        hold += 1;
        continue;
      }
      if (status !== '成約') continue;
      const date = (r.contracted_at ?? '').trim();
      if (!date) {
        undated += 1;
        continue;
      }
      count += 1;
      const yen = parseAmount(r.contract_amount);
      if (yen !== null) amount += yen;
      const type = (r.contract_type ?? '').trim();
      const key = (CONTRACT_TYPES as readonly string[]).includes(type) ? type : 'unknown';
      const cur = typeCounts.get(key) ?? { count: 0, amount: 0 };
      cur.count += 1;
      if (yen !== null) cur.amount += yen;
      typeCounts.set(key, cur);
    }
    const byType: ContractTypeRow[] = CONTRACT_TYPES.map((key) => {
      const c = typeCounts.get(key) ?? { count: 0, amount: 0 };
      return { key, label: key, count: c.count, amount: c.amount };
    });
    const unknown = typeCounts.get('unknown');
    if (unknown) byType.push({ key: 'unknown', label: '種別なし', ...unknown });
    return { count, amount, lost, hold, undated, byType };
  };

  /* 成約日（date 列＝YYYY-MM-DD）を JST のその日の0時として ms にする */
  const contractedMs = (raw: string | null | undefined): number | null => {
    const text = (raw ?? '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return null;
    const ms = Date.parse(`${text}T00:00:00+09:00`);
    return Number.isFinite(ms) ? ms : null;
  };

  const rowsContractedIn = (startMs: number, endMs: number) =>
    rows.filter((r) => {
      const ms = contractedMs(r.contracted_at);
      return ms !== null && ms >= startMs && ms < endMs;
    });

  const contractMonthData = contractMonth(rowsContractedIn(curStart, curEnd));
  const contractPrevSame = contractMonth(rowsContractedIn(prevStart, samePeriodEnd));
  const contractPrevFull = contractMonth(rowsContractedIn(prevStart, curStart));

  /* 注意書き */
  const notices: string[] = [];
  if (!contractsAvailable) {
    notices.push(
      '成約の記録欄がまだDBにありません。supabase/migration-consult-contracts-2026-12-06.sql を1回実行すると、成約（スポット／フル／ENT）が実数で出ます。'
    );
  }
  if (!input.calendarConfigured) {
    notices.push(
      'カレンダーが未接続です。予約は完了画面の「予約しました」の記録だけで数えているため、実際より少なく出ます。'
    );
  }
  if (!input.appointmentsAvailable) {
    notices.push(
      'カレンダーの予約データを読めませんでした（テーブル未作成など）。予約の件数は「予約しました」の記録だけです。'
    );
  }
  if (input.truncated) {
    notices.push('申込が非常に多いため、直近の一部だけを集計しています（件数は下限）。');
  }
  for (const n of input.extraNotices ?? []) notices.push(n);

  /* 目標 */
  const targetKey = monthKey(cur.year, cur.month);
  const targetsDef = MONTHLY_TARGETS[targetKey] ?? null;
  const targets = targetsDef
    ? {
        label: targetsDef.label,
        rows: TARGET_LABELS.map(({ key, label }) => {
          const actual = funnelActual(funnel, key, contractMonthData, contractsAvailable);
          return {
            key,
            label,
            measured: actual !== null,
            target: targetsDef.values[key] ?? 0,
            actual,
          };
        }),
      }
    : null;

  return {
    ok: true,
    available: true,
    generatedAt: now.toISOString(),
    month: {
      key: targetKey,
      label: `${cur.year}年${cur.month}月`,
      dayOfMonth: nowParts.day,
      daysInMonth: daysInMonth(cur.year, cur.month),
    },
    calendarConfigured: input.calendarConfigured,
    appointmentsAvailable: input.appointmentsAvailable,
    notices,
    funnel,
    previous: {
      key: monthKey(prev.year, prev.month),
      label: `${prev.year}年${prev.month}月`,
      samePeriod: countFunnel(rowsInPrevSame),
      full: countFunnel(rowsInPrevFull),
    },
    targets,
    contracts: {
      available: contractsAvailable,
      month: contractMonthData,
      previousSame: { count: contractPrevSame.count, amount: contractPrevSame.amount },
      previousFull: { count: contractPrevFull.count, amount: contractPrevFull.amount },
    },
    monthly,
    sources,
    otherSources,
    otherTotal,
    amounts,
    statuses,
    ages,
    genders,
    upcoming,
    upcomingTotal: upcomingRows.length,
    cancelledThisMonth: funnel.cancelled,
    followUp,
    inquiries,
  };
}

/** 目標行の実績（未計測の指標は null） */
function funnelActual(
  funnel: FunnelCounts,
  key: TargetRow['key'],
  contracts: ContractMonth,
  contractsAvailable: boolean
): number | null {
  if (key === 'applications') return funnel.applications;
  if (key === 'booked') return funnel.booked;
  if (key === 'implemented') return funnel.implemented;
  // 成約は成約日基準（記録列が無いDBでは未計測＝null）
  if (!contractsAvailable) return null;
  const typeLabel = key === 'spot' ? 'スポット' : key === 'full' ? 'フル' : 'ENT';
  const row = contracts.byType.find((t) => t.key === typeLabel);
  return row ? row.count : 0;
}

/** 成約金額を数値にする（不明・不正は null） */
function parseAmount(raw: number | string | null | undefined): number | null {
  if (raw === null || raw === undefined || raw === '') return null;
  const n = typeof raw === 'number' ? raw : Number(String(raw).replace(/,/g, ''));
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.round(n);
}

/** 空のデータ（available=false のとき画面が数字を出さないための土台） */
export function emptyDashboard(now: Date = new Date()): ConsultDashboardData {
  const p = jstParts(now.toISOString())!;
  return {
    ok: true,
    available: false,
    generatedAt: now.toISOString(),
    month: {
      key: monthKey(p.year, p.month),
      label: `${p.year}年${p.month}月`,
      dayOfMonth: p.day,
      daysInMonth: daysInMonth(p.year, p.month),
    },
    calendarConfigured: false,
    appointmentsAvailable: false,
    notices: [],
    funnel: { applications: 0, booked: 0, implemented: 0, cancelled: 0 },
    previous: {
      key: '',
      label: '',
      samePeriod: { applications: 0, booked: 0, implemented: 0, cancelled: 0 },
      full: { applications: 0, booked: 0, implemented: 0, cancelled: 0 },
    },
    targets: null,
    contracts: {
      available: false,
      month: { count: 0, amount: 0, lost: 0, hold: 0, undated: 0, byType: [] },
      previousSame: { count: 0, amount: 0 },
      previousFull: { count: 0, amount: 0 },
    },
    monthly: [],
    sources: [],
    otherSources: null,
    otherTotal: null,
    amounts: [],
    statuses: [],
    ages: [],
    genders: [],
    upcoming: [],
    upcomingTotal: 0,
    cancelledThisMonth: 0,
    followUp: { total: 0, past: 0, unknownDate: 0 },
    inquiries: null,
  };
}

/* ------------------------------------------------------------------ *
 * API が使う期間の窓（JST）。集計と同じ定義を1か所から配る
 * ------------------------------------------------------------------ */
export function dashboardWindow(now: Date = new Date()) {
  const p = jstParts(now.toISOString())!;
  const first = shiftMonth(p.year, p.month, -11);
  return {
    nowParts: p,
    /** 直近12か月の最初の月の初め（＝取得範囲の下限） */
    windowStart: new Date(jstMonthStart(first.year, first.month)).toISOString(),
    curStart: new Date(jstMonthStart(p.year, p.month)).toISOString(),
    curEnd: new Date(nextMonthStart(p.year, p.month)).toISOString(),
    monthKey: monthKey(p.year, p.month),
  };
}
