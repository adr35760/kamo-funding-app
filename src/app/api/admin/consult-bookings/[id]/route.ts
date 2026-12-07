import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase-admin';

/**
 * PATCH /api/admin/consult-bookings/[id]
 *
 * 管理画面「相談（/consult）」タブから、予約の状態と成約の記録を手で更新する。
 * 2026-12-04 t iku 承認（P0-5）／2026-12-06 成約の記録を追加。
 *
 * 🔴 更新してよい列は**この9つだけ**。
 *    appointment_status / implemented_at（予約の状態）
 *    contract_status / contract_type / contract_amount / contracted_at / contract_note（成約の記録）
 *    event_tags（参加区分・2026-12-07 追加）／ contact_note（連絡メモ・同日追加）
 *    申込の本文（氏名・メール・企画など）や booked_at、last_contacted_at には一切触らない。
 *    last_contacted_at はメール送信APIだけが書く（画面からは変えられない）。
 *    body に他のキーが来ても無視する（列を増やさない）。
 *
 * 🔴 成約の値はサーバー側で必ず検証する（画面の選択肢を信じない）。
 *    contract_status … 成約 / 失注 / 保留 / null（未入力に戻す）
 *    contract_type   … スポット / フル / ENT / null（成約のときだけ入れられる）
 *    contract_amount … 整数 0〜100,000,000（円・税込）/ null
 *    contracted_at   … YYYY-MM-DD / null
 *    contract_note   … 2000文字まで / null
 *
 * 🔴 成約の記録列が無いDB（SQL未実行）では 500 にしない。
 *    「成約の記録欄がDBにまだありません（SQL未実行）」を 409 で返す。
 *    参加区分・連絡メモの列が無いときも同じく 409（needsMigration）で返し、
 *    実行するSQLの名前を案内する（列ごとに案内が食い違わないよう名前で判別する）。
 *
 * 保護: /api/admin/* は src/middleware.ts の認証（Googleログイン or Basic認証）で守られている。
 */

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** 画面の選択肢と同じ。これ以外は受け付けない */
const ALLOWED_STATUS = ['予約済', '実施', 'キャンセル', '変更'] as const;
type AppointmentStatus = (typeof ALLOWED_STATUS)[number];

const ALLOWED_CONTRACT_STATUS = ['成約', '失注', '保留'] as const;
/** 参加区分（画面のボタンと同じ3つ・複数可） */
const ALLOWED_EVENT_TAGS = ['説明会', 'セミナー', '交流会'] as const;
const ALLOWED_CONTRACT_TYPE = ['スポット', 'フル', 'ENT'] as const;
const MAX_CONTRACT_AMOUNT = 100_000_000;
const MAX_CONTRACT_NOTE = 2000;
const MAX_CONTACT_NOTE = 2000;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const TAGS_KEYS = ['event_tags', 'contact_note'] as const;

const CONTRACT_KEYS = [
  'contract_status',
  'contract_type',
  'contract_amount',
  'contracted_at',
  'contract_note',
] as const;

const SELECT_BASE = 'id, appointment_status, implemented_at';
const SELECT_CONTRACT = ', contract_status, contract_type, contract_amount, contracted_at, contract_note';
const SELECT_TAGS = ', event_tags, last_contacted_at, contact_note';

type Body = Record<string, unknown>;

function bad(error: string, status = 400) {
  return NextResponse.json({ ok: false, error }, { status });
}

export async function PATCH(request: NextRequest, context: { params: { id: string } }) {
  const id = (context?.params?.id ?? '').trim();
  if (!UUID_RE.test(id)) return bad('invalid id');

  let body: Body;
  try {
    body = (await request.json()) as Body;
  } catch {
    return bad('invalid body');
  }
  if (!body || typeof body !== 'object') return bad('invalid body');

  const patch: Record<string, unknown> = {};

  /* 1) 予約の状態（未指定なら触らない） */
  if ('appointment_status' in body) {
    const rawStatus = body.appointment_status;
    let nextStatus: AppointmentStatus | null = null;
    if (rawStatus === null || rawStatus === '') {
      nextStatus = null;
    } else if (
      typeof rawStatus === 'string' &&
      (ALLOWED_STATUS as readonly string[]).includes(rawStatus)
    ) {
      nextStatus = rawStatus as AppointmentStatus;
    } else {
      return bad(`appointment_status は ${ALLOWED_STATUS.join(' / ')} のいずれかです`);
    }
    patch.appointment_status = nextStatus;
  }

  /* 2) 実施日時（ISO文字列 or null） */
  if ('implemented_at' in body) {
    const raw = body.implemented_at;
    if (raw === null || raw === '') {
      patch.implemented_at = null;
    } else if (typeof raw === 'string') {
      const d = new Date(raw);
      if (Number.isNaN(d.getTime())) return bad('implemented_at の日時が不正です');
      patch.implemented_at = d.toISOString();
    } else {
      return bad('implemented_at の日時が不正です');
    }
  }

  /* 3) 成約の結果 */
  if ('contract_status' in body) {
    const raw = body.contract_status;
    if (raw === null || raw === '') {
      patch.contract_status = null;
    } else if (
      typeof raw === 'string' &&
      (ALLOWED_CONTRACT_STATUS as readonly string[]).includes(raw)
    ) {
      patch.contract_status = raw;
    } else {
      return bad(`結果は ${ALLOWED_CONTRACT_STATUS.join(' / ')} のいずれかです`);
    }
  }

  /* 4) 成約の種別（成約のときだけ） */
  if ('contract_type' in body) {
    const raw = body.contract_type;
    if (raw === null || raw === '') {
      patch.contract_type = null;
    } else if (
      typeof raw === 'string' &&
      (ALLOWED_CONTRACT_TYPE as readonly string[]).includes(raw)
    ) {
      // 種別を入れるときは「成約」でなければならない（同じリクエストで結果も送る）
      if (patch.contract_status !== '成約') {
        return bad('種別は結果が「成約」のときだけ選べます');
      }
      patch.contract_type = raw;
    } else {
      return bad(`種別は ${ALLOWED_CONTRACT_TYPE.join(' / ')} のいずれかです`);
    }
  }

  /* 5) 成約金額（整数・0〜1億円） */
  if ('contract_amount' in body) {
    const raw = body.contract_amount;
    if (raw === null || raw === '') {
      patch.contract_amount = null;
    } else {
      const n =
        typeof raw === 'number'
          ? raw
          : typeof raw === 'string'
            ? Number(raw.replace(/,/g, '').trim())
            : NaN;
      if (!Number.isFinite(n) || !Number.isInteger(n) || n < 0 || n > MAX_CONTRACT_AMOUNT) {
        return bad('成約金額は 0〜100,000,000 円の整数で入力してください');
      }
      patch.contract_amount = n;
    }
  }

  /* 6) 成約日（YYYY-MM-DD） */
  if ('contracted_at' in body) {
    const raw = body.contracted_at;
    if (raw === null || raw === '') {
      patch.contracted_at = null;
    } else if (typeof raw === 'string' && DATE_RE.test(raw.trim())) {
      const text = raw.trim();
      // 2026-02-31 のような存在しない日を弾く
      const d = new Date(`${text}T00:00:00Z`);
      if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== text) {
        return bad('成約日が不正です（YYYY-MM-DD）');
      }
      patch.contracted_at = text;
    } else {
      return bad('成約日が不正です（YYYY-MM-DD）');
    }
  }

  /* 7) メモ（2000文字まで） */
  if ('contract_note' in body) {
    const raw = body.contract_note;
    if (raw === null || raw === '') {
      patch.contract_note = null;
    } else if (typeof raw === 'string') {
      if (raw.length > MAX_CONTRACT_NOTE) {
        return bad(`メモは${MAX_CONTRACT_NOTE}文字までにしてください`);
      }
      patch.contract_note = raw;
    } else {
      return bad('メモの形式が不正です');
    }
  }

  /* 8) 参加区分（複数可・3つ以外は受け付けない・重複は落とす） */
  if ('event_tags' in body) {
    const raw = body.event_tags;
    if (!Array.isArray(raw)) return bad('参加区分は配列で送ってください');
    const tags: string[] = [];
    for (const value of raw) {
      if (typeof value !== 'string') return bad('参加区分の形式が不正です');
      const tag = value.trim();
      if (!tag) continue;
      if (!(ALLOWED_EVENT_TAGS as readonly string[]).includes(tag)) {
        return bad(`参加区分は ${ALLOWED_EVENT_TAGS.join(' / ')} のいずれかです`);
      }
      if (!tags.includes(tag)) tags.push(tag);
    }
    patch.event_tags = tags;
  }

  /* 9) 連絡メモ（2000文字まで） */
  if ('contact_note' in body) {
    const raw = body.contact_note;
    if (raw === null || raw === '') {
      patch.contact_note = null;
    } else if (typeof raw === 'string') {
      if (raw.length > MAX_CONTACT_NOTE) {
        return bad(`連絡メモは${MAX_CONTACT_NOTE}文字までにしてください`);
      }
      patch.contact_note = raw;
    } else {
      return bad('連絡メモの形式が不正です');
    }
  }

  if (Object.keys(patch).length === 0) {
    return bad('更新する項目がありません');
  }

  const touchesContract = CONTRACT_KEYS.some((key) => key in patch);
  const touchesTags = TAGS_KEYS.some((key) => key in patch);
  const selectColumns = touchesContract
    ? touchesTags
      ? SELECT_BASE + SELECT_CONTRACT + SELECT_TAGS
      : SELECT_BASE + SELECT_CONTRACT
    : touchesTags
      ? SELECT_BASE + SELECT_TAGS
      : SELECT_BASE;

  try {
    const supabase = getSupabaseAdmin();

    // 実施に変えたときに implemented_at が空なら、今の時刻を入れる（画面での手入力を省く）
    if (patch.appointment_status === '実施' && !('implemented_at' in patch)) {
      const { data: current, error: readError } = await supabase
        .from('consult_bookings')
        .select('implemented_at')
        .eq('id', id)
        .maybeSingle();
      if (readError) {
        if (isMissingColumn(readError, ['appointment_status', 'implemented_at'])) {
          return bad(
            'supabase/migration-appointments-2026-12-04.sql を実行すると、この更新が使えます（未実行です）',
            409
          );
        }
        return bad(readError.message, 500);
      }
      if (!current?.implemented_at) patch.implemented_at = new Date().toISOString();
    }

    const { data, error } = await supabase
      .from('consult_bookings')
      .update(patch)
      .eq('id', id)
      .select(selectColumns)
      .maybeSingle();

    if (error) {
      // 新しく足した成約の列を先に見る（両方 42703 で返るため、名前で判別する）
      // 列が2組（成約／参加）に増えたので、**メッセージが名指しした列の組**で判定する
      // （どちらも 42703 で返るため、名指しが無いときの取り違えを防ぐ）
      const missingContract =
        touchesContract &&
        isMissingColumn(error, [...CONTRACT_KEYS]) &&
        !namesColumn(error, [...TAGS_KEYS]);
      const missingTags =
        touchesTags &&
        isMissingColumn(error, [...TAGS_KEYS]) &&
        !namesColumn(error, [...CONTRACT_KEYS]);

      if (missingContract) {
        return NextResponse.json(
          {
            ok: false,
            needsMigration: true,
            error:
              '成約の記録欄がDBにまだありません。Supabase の SQL Editor で migration-consult-contracts-2026-12-06.sql を実行してください（1回でOK）。',
          },
          { status: 409 }
        );
      }
      if (missingTags) {
        return NextResponse.json(
          {
            ok: false,
            needsMigration: true,
            error:
              '参加区分・連絡メモの欄がDBにまだありません。Supabase の SQL Editor で migration-consult-tags-mail-2026-12-07.sql を実行してください（1回でOK）。',
          },
          { status: 409 }
        );
      }
      if (isMissingColumn(error, ['appointment_status', 'implemented_at'])) {
        return bad(
          'supabase/migration-appointments-2026-12-04.sql を実行すると、この更新が使えます（未実行です）',
          409
        );
      }
      console.error('[admin/consult-bookings PATCH] 更新に失敗:', error.message);
      return bad(error.message, 500);
    }

    if (!data) return bad('該当する申込が見つかりません', 404);

    return NextResponse.json({ ok: true, booking: data });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    console.error('[admin/consult-bookings PATCH] error:', message);
    return bad(message, 500);
  }
}

/** エラーのメッセージが、その列名を名指ししているか */
function namesColumn(error: { code?: string; message?: string }, columns: string[]): boolean {
  const m = (error.message || '').toLowerCase();
  return columns.some((c) => m.includes(c.toLowerCase()));
}

/**
 * 指定した列が未追加（マイグレーション未実行）かを判定する。
 * 42703 / PGRST204 は「どの列か」をメッセージに含めるので、列名で判別する
 * （成約の列と予約の列を混同すると、実行するSQLの案内が食い違う）。
 */
function isMissingColumn(error: { code?: string; message?: string }, columns: string[]): boolean {
  const m = (error.message || '').toLowerCase();
  const named = columns.some((c) => m.includes(c.toLowerCase()));
  if (named) return true;
  if (error.code === '42703' || error.code === 'PGRST204') {
    // 列名が読めないときの保険（更新対象はこの列だけなので、列なしとみなす）
    return !/row-level security|permission|violates/i.test(m);
  }
  return /column .* does not exist|could not find the .* column|schema cache/i.test(m);
}
