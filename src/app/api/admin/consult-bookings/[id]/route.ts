import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase-admin';

/**
 * PATCH /api/admin/consult-bookings/[id]
 *
 * 管理画面「相談（/consult）」タブから、予約の状態を手で更新する。
 * 2026-12-04 t iku 承認（P0-5）。
 *
 * 🔴 更新してよいのは **appointment_status と implemented_at の2列だけ**。
 *    申込の本文（氏名・メール・企画など）や booked_at には一切触らない。
 *    body に他のキーが来ても無視する（列を増やさない）。
 *
 * 保護: /api/admin/* は src/middleware.ts の認証（Googleログイン or Basic認証）で守られている。
 */

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** 画面の選択肢と同じ。これ以外は受け付けない */
const ALLOWED_STATUS = ['予約済', '実施', 'キャンセル', '変更'] as const;
type AppointmentStatus = (typeof ALLOWED_STATUS)[number];

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function PATCH(request: NextRequest, context: { params: { id: string } }) {
  const id = (context?.params?.id ?? '').trim();
  if (!UUID_RE.test(id)) {
    return NextResponse.json({ ok: false, error: 'invalid id' }, { status: 400 });
  }

  let body: { appointment_status?: unknown; implemented_at?: unknown };
  try {
    body = (await request.json()) as { appointment_status?: unknown; implemented_at?: unknown };
  } catch {
    return NextResponse.json({ ok: false, error: 'invalid body' }, { status: 400 });
  }

  // appointment_status: 4つのいずれか、または null（未設定に戻す）
  if (!('appointment_status' in body)) {
    return NextResponse.json(
      { ok: false, error: 'appointment_status を指定してください' },
      { status: 400 }
    );
  }
  const rawStatus = body.appointment_status;
  let nextStatus: AppointmentStatus | null = null;
  if (rawStatus === null || rawStatus === '') {
    nextStatus = null;
  } else if (typeof rawStatus === 'string' && (ALLOWED_STATUS as readonly string[]).includes(rawStatus)) {
    nextStatus = rawStatus as AppointmentStatus;
  } else {
    return NextResponse.json(
      { ok: false, error: `appointment_status は ${ALLOWED_STATUS.join(' / ')} のいずれかです` },
      { status: 400 }
    );
  }

  // implemented_at: ISO文字列 or null（未指定なら今の値を保つ）
  let implementedAt: string | null | undefined;
  if ('implemented_at' in body) {
    const raw = body.implemented_at;
    if (raw === null || raw === '') {
      implementedAt = null;
    } else if (typeof raw === 'string') {
      const d = new Date(raw);
      if (Number.isNaN(d.getTime())) {
        return NextResponse.json({ ok: false, error: 'implemented_at の日時が不正です' }, { status: 400 });
      }
      implementedAt = d.toISOString();
    } else {
      return NextResponse.json({ ok: false, error: 'implemented_at の日時が不正です' }, { status: 400 });
    }
  }

  try {
    const supabase = getSupabaseAdmin();

    // 実施に変えたときに implemented_at が空なら、今の時刻を入れる（画面での手入力を省く）
    if (implementedAt === undefined && nextStatus === '実施') {
      const { data: current, error: readError } = await supabase
        .from('consult_bookings')
        .select('implemented_at')
        .eq('id', id)
        .maybeSingle();
      if (readError) {
        if (isMissingColumn(readError)) {
          return NextResponse.json(
            {
              ok: false,
              error:
                'supabase/migration-appointments-2026-12-04.sql を実行すると、この更新が使えます（未実行です）',
            },
            { status: 409 }
          );
        }
        return NextResponse.json({ ok: false, error: readError.message }, { status: 500 });
      }
      if (!current?.implemented_at) implementedAt = new Date().toISOString();
    }

    const patch: Record<string, unknown> = { appointment_status: nextStatus };
    if (implementedAt !== undefined) patch.implemented_at = implementedAt;

    const { data, error } = await supabase
      .from('consult_bookings')
      .update(patch)
      .eq('id', id)
      .select('id, appointment_status, implemented_at')
      .maybeSingle();

    if (error) {
      if (isMissingColumn(error)) {
        return NextResponse.json(
          {
            ok: false,
            error:
              'supabase/migration-appointments-2026-12-04.sql を実行すると、この更新が使えます（未実行です）',
          },
          { status: 409 }
        );
      }
      console.error('[admin/consult-bookings PATCH] 更新に失敗:', error.message);
      return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
    }

    if (!data) {
      return NextResponse.json({ ok: false, error: '該当する申込が見つかりません' }, { status: 404 });
    }

    return NextResponse.json({ ok: true, booking: data });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    console.error('[admin/consult-bookings PATCH] error:', message);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}

/** appointment_status / implemented_at 列が未追加（マイグレーション未実行）かを判定する */
function isMissingColumn(error: { code?: string; message?: string }): boolean {
  if (error.code === '42703' || error.code === 'PGRST204') return true;
  const m = (error.message || '').toLowerCase();
  return (
    /appointment_status|implemented_at/.test(m) &&
    /column|does not exist|could not find|schema cache/i.test(m)
  );
}
