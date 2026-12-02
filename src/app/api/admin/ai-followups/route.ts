import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase-admin';
import { AI_SHEET_FOLLOWUP_SUBJECT, aiSheetFollowUpHtml, sendAiSheetFollowUpEmail } from '@/lib/email';
import { normalizeEmail } from '@/lib/email-address';

/**
 * /api/admin/ai-followups
 *
 * AIシート提出者へのフォロー（リマインド）メールの **承認** を扱う。
 *
 * 🔴 2026-12-02 t iku指示: 自動送信はせず、必ず生島さん（事務局）の確認を
 *    取ってから送る。cron は `followup_status='pending'` を作るところまで。
 *    このAPIの POST が「承認して送信」の実行点になる。
 *
 * GET  : 承認待ちの一覧（管理画面の「AI生成結果」タブ上部に出す）
 * POST : { id, action: 'approve' | 'skip' }
 *        approve → 1通送信し、成功したら sent / 失敗したら pending のまま理由を残す
 *        skip    → 見送り（skipped）。送信しない。
 *
 * 保護: src/middleware.ts の Basic認証 / Googleログイン（/api/admin/:path*）
 */
export const dynamic = 'force-dynamic';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(request: NextRequest) {
  try {
    const supabase = getSupabaseAdmin();
    const previewId = request.nextUrl.searchParams.get('id');

    // 文面プレビュー（承認前に内容を確認するため）
    if (previewId) {
      if (!UUID_RE.test(previewId.trim())) {
        return NextResponse.json({ ok: false, error: 'id が正しくありません' }, { status: 400 });
      }
      const { data: row, error: rowError } = await supabase
        .from('ai_generations')
        .select('title, creator_name')
        .eq('id', previewId.trim())
        .maybeSingle();
      if (rowError) return NextResponse.json({ ok: false, error: rowError.message }, { status: 500 });
      if (!row) return NextResponse.json({ ok: false, error: '対象が見つかりません' }, { status: 404 });
      return NextResponse.json({
        ok: true,
        subject: AI_SHEET_FOLLOWUP_SUBJECT,
        html: aiSheetFollowUpHtml({ name: row.creator_name ?? undefined, title: row.title ?? undefined }),
      });
    }

    const { data, error } = await supabase
      .from('ai_generations')
      .select('id, title, creator_name, contact_email, created_at, followup_pending_at')
      .eq('followup_status', 'pending')
      .order('created_at', { ascending: true })
      .limit(100);
    if (error) {
      if (isMissingColumn(error)) {
        return NextResponse.json({ ok: true, pending: [], needsMigration: true });
      }
      return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
    }
    return NextResponse.json({ ok: true, pending: data ?? [] });
  } catch (err) {
    console.error('API /admin/ai-followups GET error:', err);
    return NextResponse.json({ ok: false, error: '取得に失敗しました' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as { id?: string; action?: string; approvedBy?: string };
    const id = String(body.id ?? '').trim();
    const action = body.action === 'skip' ? 'skip' : body.action === 'approve' ? 'approve' : '';
    if (!UUID_RE.test(id)) {
      return NextResponse.json({ ok: false, error: 'id が正しくありません' }, { status: 400 });
    }
    if (!action) {
      return NextResponse.json({ ok: false, error: 'action は approve か skip です' }, { status: 400 });
    }

    const supabase = getSupabaseAdmin();
    const { data: row, error: findError } = await supabase
      .from('ai_generations')
      .select('id, title, creator_name, contact_email, followup_status')
      .eq('id', id)
      .maybeSingle();
    if (findError) {
      if (isMissingColumn(findError)) {
        return NextResponse.json(
          { ok: false, needsMigration: true, error: 'フォロー機能のSQLが未実行です' },
          { status: 409 }
        );
      }
      return NextResponse.json({ ok: false, error: findError.message }, { status: 500 });
    }
    if (!row) {
      return NextResponse.json({ ok: false, error: '対象が見つかりません' }, { status: 404 });
    }
    if (row.followup_status !== 'pending') {
      return NextResponse.json(
        { ok: false, error: `承認待ちではありません（現在: ${row.followup_status ?? '未処理'}）` },
        { status: 409 }
      );
    }

    if (action === 'skip') {
      const { error } = await supabase
        .from('ai_generations')
        .update({
          followup_status: 'skipped',
          followup_approved_at: new Date().toISOString(),
          followup_approved_by: String(body.approvedBy ?? '管理画面').slice(0, 100),
          followup_error: null,
        })
        .eq('id', id);
      if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
      return NextResponse.json({ ok: true, skipped: true });
    }

    // 承認時にも診断予約を再確認する（承認待ちになった後に予約が入る場合がある）
    const email = normalizeEmail(row.contact_email);
    if (email) {
      const { data: booking } = await supabase
        .from('consult_bookings')
        .select('id')
        .eq('email', email)
        .limit(1)
        .maybeSingle();
      if (booking) {
        return NextResponse.json(
          { ok: false, error: 'この宛先は既に診断予約が入っています。送らずに見送るか、個別にご対応ください' },
          { status: 409 }
        );
      }
    }
    if (!email) {
      return NextResponse.json({ ok: false, error: '宛先メールアドレスがありません' }, { status: 400 });
    }

    const result = await sendAiSheetFollowUpEmail(email, {
      name: row.creator_name ?? undefined,
      title: row.title ?? undefined,
    });
    if (!result.success) {
      await supabase
        .from('ai_generations')
        .update({ followup_error: (result.error || 'unknown error').slice(0, 500) })
        .eq('id', id);
      return NextResponse.json(
        { ok: false, error: `送信に失敗しました: ${result.error || '不明なエラー'}` },
        { status: 502 }
      );
    }

    const { error } = await supabase
      .from('ai_generations')
      .update({
        followup_status: 'sent',
        followup_sent_at: new Date().toISOString(),
        followup_approved_at: new Date().toISOString(),
        followup_approved_by: String(body.approvedBy ?? '管理画面').slice(0, 100),
        followup_error: null,
      })
      .eq('id', id);
    if (error) {
      // メールは送れているので、状態更新の失敗だけを返す（再送はしない）
      return NextResponse.json({ ok: true, sent: true, warning: '送信は完了しましたが、状態の記録に失敗しました' });
    }
    return NextResponse.json({ ok: true, sent: true });
  } catch (err) {
    console.error('API /admin/ai-followups POST error:', err);
    return NextResponse.json({ ok: false, error: '処理中にエラーが発生しました' }, { status: 500 });
  }
}

function isMissingColumn(error: { code?: string; message?: string }): boolean {
  const msg = error.message || '';
  return (
    error.code === '42703' ||
    error.code === 'PGRST204' ||
    (/followup_status|followup_pending_at/.test(msg) && /column|could not find|does not exist/i.test(msg))
  );
}
