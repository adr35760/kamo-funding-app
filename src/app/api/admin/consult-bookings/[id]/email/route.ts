import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase-admin';
import { sendConsultMail } from '@/lib/email';
import {
  CONSULT_MAIL_TEMPLATES,
  buildConsultMail,
  consultMailLogType,
  consultMailTemplateMeta,
  isConsultMailTemplateAllowed,
  isConsultMailTemplateId,
} from '@/lib/consult-mail';
import { appendConsultHistory } from '@/lib/consult-history-server';
import { adminActor } from '@/lib/admin-actor';

/**
 * POST /api/admin/consult-bookings/[id]/email
 *
 * 管理画面「相談（/consult）」の1行から、案内メールを1通送る（2026-12-07 t iku 依頼）。
 *
 * 🔴 設計方針:
 *   1. **宛先と氏名・予約日時はサーバーがDBから引く**。クライアントから受け取るのは
 *      templateId・追記（extraNote）・dryRun だけ。本文全文や宛先を受け取らない＝改ざん防止。
 *   2. 本文は src/lib/consult-mail.ts のテンプレートから組み立てる
 *      （画面のプレビューと同じ関数なので、見た目と送信内容が一致する）。
 *   3. 送信できたときだけ:
 *        - email_logs に1行（template_type = consult_*、宛先・件名つき）… 送信ログの正
 *        - consult_booking_events に1行 … その人の履歴に「メールを送った」を残す
 *        - consult_bookings.last_contacted_at … 一覧の「最終連絡」
 *      記録に失敗しても**送信は成功として返す**（記録できないことを送信失敗にしない）。
 *   4. リマインド（前日・当日）は予約日時が要る。予約が無い行では 400 で断る。
 *      未予約フォローは逆に、予約が入っている行では断る（誤送信を防ぐ）。
 *   5. **DRY RUN**: body.dryRun=true または環境変数 EMAIL_DRY_RUN=1 のときは
 *      送信も記録もせず、組み立てた宛先・件名・本文だけを返す。
 *      本番の宛先に送らずに文面を確認するためのもの（テスト用）。
 *
 * 🔴 人が画面で押したときだけ送る。読み込み時の自動送信・一括送信は作らない。
 * 🔴 個人情報（氏名・メール・本文）は GA4 に送らない（このルートはGA4を一切呼ばない）。
 *
 * 保護: /api/admin/* は src/middleware.ts の認証（Googleログイン or Basic認証）で守られている。
 */

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_EXTRA_NOTE = 2000;
const CONSULT_MINUTES_FALLBACK = 45;

interface Body {
  templateId?: unknown;
  extraNote?: unknown;
  dryRun?: unknown;
}

function bad(error: string, status = 400) {
  return NextResponse.json({ ok: false, error }, { status });
}

/** 送信ログ（email_logs）を1行足す。失敗しても本体は止めない */
async function logConsultMail(params: {
  bookingId: string;
  to: string;
  subject: string;
  templateId: string;
  success: boolean;
  error?: string;
}): Promise<boolean> {
  try {
    const supabase = getSupabaseAdmin();
    const { error } = await supabase.from('email_logs').insert({
      registration_id: null,
      consult_booking_id: params.bookingId,
      template_type: `consult_${params.templateId}`,
      to_email: params.to,
      subject: params.subject.slice(0, 300),
      status: params.success ? 'sent' : 'failed',
      error_message: params.success ? null : (params.error ?? 'unknown error').slice(0, 500),
      sent_at: new Date().toISOString(),
    });
    if (error) {
      console.warn('[admin/consult email] email_logs に記録できませんでした（送信結果は変えません）:', error.message);
      return false;
    }
    return true;
  } catch (e) {
    console.warn('[admin/consult email] email_logs 記録中の例外（送信結果は変えません）:', e);
    return false;
  }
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

  if (!isConsultMailTemplateId(body.templateId)) {
    return bad(
      `テンプレートは ${CONSULT_MAIL_TEMPLATES.map((t) => t.id).join(' / ')} のいずれかです`
    );
  }
  const templateId = body.templateId;
  const meta = consultMailTemplateMeta(templateId);

  let extraNote: string | null = null;
  if (body.extraNote !== undefined && body.extraNote !== null) {
    if (typeof body.extraNote !== 'string') return bad('追記の形式が不正です');
    if (body.extraNote.length > MAX_EXTRA_NOTE) {
      return bad(`追記は${MAX_EXTRA_NOTE}文字までにしてください`);
    }
    extraNote = body.extraNote.trim() ? body.extraNote : null;
  }

  const dryRun = body.dryRun === true || process.env.EMAIL_DRY_RUN === '1';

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

    // 予約日時はカレンダーの実予約から引く（クリックの booked_at は使わない）
    let appointmentStartAt: string | null = null;
    const { data: appt, error: apptError } = await supabase
      .from('appointment_bookings')
      .select('start_at, status')
      .eq('matched_consult_id', id)
      .neq('status', 'cancelled')
      .not('start_at', 'is', null)
      .order('start_at', { ascending: true })
      .limit(1)
      .maybeSingle();
    if (apptError) {
      // 予約テーブルが無い環境でも、リマインド以外は送れるようにする
      console.warn('[admin/consult email] 予約の読み取りに失敗:', apptError.message);
    } else if (appt?.start_at) {
      appointmentStartAt = String(appt.start_at);
    }

    if (meta.needsAppointment && !appointmentStartAt) {
      return bad(
        'この申込にはカレンダーの予約が入っていないため、リマインドは送れません（先に予約の日時をご確認ください）'
      );
    }
    if (meta.onlyWhenUnbooked && appointmentStartAt) {
      return bad(
        'この申込には予約が入っているため、未予約フォローは送れません（リマインドか日程案内をお使いください）'
      );
    }
    if (!isConsultMailTemplateAllowed(templateId, Boolean(appointmentStartAt))) {
      return bad('この文面はこの行では送れません');
    }

    const content = buildConsultMail(templateId, {
      name,
      extraNote,
      appointment: { startAt: appointmentStartAt, minutes: CONSULT_MINUTES_FALLBACK },
    });

    if (dryRun) {
      return NextResponse.json({
        ok: true,
        dryRun: true,
        sentTo: to,
        templateId,
        subject: content.subject,
        text: content.text,
        appointmentStartAt,
      });
    }

    const sent = await sendConsultMail({
      to,
      name,
      templateId,
      extraNote,
      appointment: { startAt: appointmentStartAt, minutes: CONSULT_MINUTES_FALLBACK },
    });
    if (!sent.success) {
      await logConsultMail({
        bookingId: id,
        to,
        subject: content.subject,
        templateId,
        success: false,
        error: sent.error,
      });
      return bad(sent.error || 'メールを送信できませんでした', 500);
    }

    const subject = sent.subject ?? content.subject;
    const logged = await logConsultMail({
      bookingId: id,
      to,
      subject,
      templateId,
      success: true,
    });

    // 最終連絡日時（列が無いDBでは飛ばす＝送信は成功のまま）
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
      if (!missingColumn) {
        console.error('[admin/consult-bookings email] 最終連絡日時の記録に失敗:', message);
      }
    }

    const actor = await adminActor();
    const historyLogged = await appendConsultHistory({
      bookingId: id,
      kind: 'email',
      title: `メールを送った（${meta.label}）`,
      detail: subject,
      toValue: to,
      actor,
      occurredAt: now,
    });

    return NextResponse.json({
      ok: true,
      sentTo: to,
      templateId,
      subject,
      lastContactedAt,
      logged,
      historyLogged,
      appointmentStartAt,
      logType: consultMailLogType(templateId),
    });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    console.error('[admin/consult-bookings email] error:', message);
    return bad(message, 500);
  }
}
