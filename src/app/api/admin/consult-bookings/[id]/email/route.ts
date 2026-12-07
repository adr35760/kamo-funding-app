import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase-admin';
import { sendConsultMail } from '@/lib/email';
import {
  CONSULT_MAIL_TEMPLATES,
  isConsultMailTemplateId,
} from '@/lib/consult-mail';

/**
 * POST /api/admin/consult-bookings/[id]/email
 *
 * 管理画面「相談（/consult）」の1行から、案内メールを1通送る（2026-12-07 t iku 依頼）。
 *
 * 🔴 設計方針:
 *   1. **宛先と氏名はサーバーがDBから引く**。クライアントから受け取るのは
 *      templateId と追記（extraNote）だけ。本文全文や宛先を受け取らない＝改ざん防止。
 *   2. 本文は src/lib/consult-mail.ts の4テンプレートから組み立てる
 *      （画面のプレビューと同じ関数なので、見た目と送信内容が一致する）。
 *   3. 送信できたときだけ last_contacted_at を now() で記録する（ベストエフォート）。
 *      列が無いDB（SQL未実行）では記録を飛ばし、**送信自体は成功として返す**
 *      （記録が残らないことでメールが送れない、という事故を避ける）。
 *   4. 失敗時はメール送信基盤のエラーをそのまま返す（500）。
 *
 * 🔴 人が画面で押したときだけ送る。読み込み時の自動送信・一括送信は作らない。
 *
 * 保護: /api/admin/* は src/middleware.ts の認証（Googleログイン or Basic認証）で守られている。
 */

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_EXTRA_NOTE = 2000;

interface Body {
  templateId?: unknown;
  extraNote?: unknown;
}

function bad(error: string, status = 400) {
  return NextResponse.json({ ok: false, error }, { status });
}

export async function POST(request: NextRequest, context: { params: { id: string } }) {
  const id = (context?.params?.id ?? '').trim();
  if (!UUID_RE.test(id)) return bad('invalid id');

  let body: Body;
  try {
    body = (await request.json()) as Body;
  } catch {
    return bad('invalid body');
  }
  if (!body || typeof body !== 'object') return bad('invalid body');

  // テンプレートは4つのどれか（画面の選択肢を信じない）
  if (!isConsultMailTemplateId(body.templateId)) {
    return bad(
      `テンプレートは ${CONSULT_MAIL_TEMPLATES.map((t) => t.id).join(' / ')} のいずれかです`
    );
  }
  const templateId = body.templateId;

  // 追記は任意・2000文字まで
  let extraNote: string | null = null;
  if (body.extraNote !== undefined && body.extraNote !== null) {
    if (typeof body.extraNote !== 'string') return bad('追記の形式が不正です');
    if (body.extraNote.length > MAX_EXTRA_NOTE) {
      return bad(`追記は${MAX_EXTRA_NOTE}文字までにしてください`);
    }
    extraNote = body.extraNote.trim() ? body.extraNote : null;
  }

  try {
    const supabase = getSupabaseAdmin();

    const { data: row, error: readError } = await supabase
      .from('consult_bookings')
      .select('id, name, email')
      .eq('id', id)
      .maybeSingle();

    if (readError) {
      console.error('[admin/consult-bookings email] 読み取りに失敗:', readError.message);
      return bad('申込者の情報を読み取れませんでした: ' + readError.message, 500);
    }
    if (!row) return bad('該当する申込が見つかりません', 404);

    const to = String(row.email ?? '').trim();
    if (!to) return bad('この申込にはメールアドレスが登録されていません（送信できません）');

    const name = String(row.name ?? '').trim();

    const sent = await sendConsultMail({ to, name, templateId, extraNote });
    if (!sent.success) {
      // 送信基盤のエラーをそのまま返す（画面に「送れなかった理由」を出す）
      return bad(sent.error || 'メールを送信できませんでした', 500);
    }

    // 最終連絡日時を記録（列が無いDBでは飛ばす＝送信は成功のまま）
    const now = new Date().toISOString();
    let lastContactedAt: string | null = now;
    const { error: touchError } = await supabase
      .from('consult_bookings')
      .update({ last_contacted_at: now })
      .eq('id', id);
    if (touchError) {
      lastContactedAt = null;
      const message = touchError.message || '';
      const missingColumn =
        touchError.code === '42703' ||
        touchError.code === 'PGRST204' ||
        /last_contacted_at/i.test(message);
      if (missingColumn) {
        console.warn(
          '[admin/consult-bookings email] last_contacted_at が無いため記録を飛ばしました（メールは送信済み）'
        );
      } else {
        console.error('[admin/consult-bookings email] 最終連絡日時の記録に失敗:', message);
      }
    }

    return NextResponse.json({
      ok: true,
      sentTo: to,
      templateId,
      subject: sent.subject ?? null,
      lastContactedAt,
    });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    console.error('[admin/consult-bookings email] error:', message);
    return bad(message, 500);
  }
}
