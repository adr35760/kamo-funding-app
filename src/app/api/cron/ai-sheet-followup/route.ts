import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase-admin';
import { sendAiFollowupApprovalRequestEmail, type AiFollowupApprovalItem } from '@/lib/email';
import { normalizeEmail, isValidEmail } from '@/lib/email-address';

/**
 * GET /api/cron/ai-sheet-followup
 *
 * AIシート（/ai-tool の「結果をKAMOに送信」）の提出者へのフォローを
 * **承認待ちにする** cron。送信そのものはここでは行わない。
 *
 * 🔴 2026-12-02 t iku指示:
 *   「送信する前に、このメールを送るのかどうかの確認を必ず生島まで」。
 *   → 提出から1日後に `followup_status='pending'` を作り、
 *     事務局（生島さん）へ承認依頼メールを1通送る。
 *     実際の送信は管理画面の「承認して送信」で行う（/api/admin/ai-followups）。
 *
 * 対象:
 *  - contact_email があり、形式が正しい
 *  - 提出から1日以上経過（FOLLOWUP_AFTER_DAYS）
 *  - 2026-12-03 以降の提出（過去のテスト宛先に一斉送信しないための歯止め）
 *  - consult（無料診断）の予約が同じメールで入っていない
 *  - まだ未処理（followup_status が NULL）
 *
 * 同じメールで複数シートが出ている場合は **新しい1件だけ**を承認待ちにし、
 * 残りは「同一アドレスの別シート」として見送りにする（二重送信を防ぐ）。
 *
 * 認証: Authorization: Bearer <CRON_SECRET>（Vercel Cron が自動付与）
 *       開発環境（NODE_ENV=development）のみシークレットなしを許可。
 */
export const dynamic = 'force-dynamic';

/** 提出から何日後に承認待ちにするか（変えるならここ1箇所） */
const FOLLOWUP_AFTER_DAYS = 1;

/** これより前のシートには送らない（機能開始前の過去データ対策） */
const FOLLOWUP_SINCE = '2026-12-03T00:00:00+09:00';

/** 1回のcronで処理する最大行数 */
const MAX_PER_RUN = 100;

export async function GET(request: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  const isProd = process.env.NODE_ENV === 'production';
  if (isProd && !cronSecret) {
    return NextResponse.json(
      { ok: false, error: 'CRON_SECRET が設定されていません。Vercel環境変数に設定してください。' },
      { status: 401 }
    );
  }
  if (cronSecret) {
    const auth = request.headers.get('authorization') || '';
    if (auth !== `Bearer ${cronSecret}`) {
      return NextResponse.json({ ok: false, error: 'unauthorized' }, { status: 401 });
    }
  } else if (isProd) {
    return NextResponse.json({ ok: false, error: 'unauthorized' }, { status: 401 });
  }

  try {
    const supabase = getSupabaseAdmin();
    const now = new Date();
    const cutoff = new Date(now.getTime() - FOLLOWUP_AFTER_DAYS * 24 * 60 * 60 * 1000);

    const { data: rows, error } = await supabase
      .from('ai_generations')
      .select('id, title, creator_name, contact_email, created_at, followup_status')
      .is('followup_status', null)
      .gte('created_at', FOLLOWUP_SINCE)
      .lte('created_at', cutoff.toISOString())
      .order('created_at', { ascending: true })
      .limit(MAX_PER_RUN);

    if (error) {
      if (isMissingFollowupColumn(error)) {
        return NextResponse.json({
          ok: true,
          needsMigration: true,
          message:
            'supabase/migration-ai-sheet-followup-2026-12-02.sql を実行すると、承認待ちの作成が始まります（未実行の間は何もしません）',
        });
      }
      return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
    }

    // 宛先ごとに1件へまとめる（同じ人の複数シートで二重に送らない）
    type Target = { email: string; id: string; title?: string; name?: string; createdAt: string };
    const targets = new Map<string, Target>();
    const duplicateIds: string[] = [];
    for (const row of rows ?? []) {
      const email = normalizeEmail(row.contact_email);
      if (!email || !isValidEmail(email)) continue;
      const createdAt = String(row.created_at ?? '');
      const existing = targets.get(email);
      if (!existing) {
        targets.set(email, {
          email,
          id: row.id,
          title: row.title ?? undefined,
          name: row.creator_name ?? undefined,
          createdAt,
        });
      } else if (createdAt > existing.createdAt) {
        // 新しいほうを残し、古いほうは見送りに回す
        duplicateIds.push(existing.id);
        targets.set(email, {
          email,
          id: row.id,
          title: row.title ?? undefined,
          name: row.creator_name ?? undefined,
          createdAt,
        });
      } else {
        duplicateIds.push(row.id);
      }
    }

    // 診断予約が既に入っている相手は対象外（メールは大文字小文字を無視）
    const booked = new Set<string>();
    const targetList = Array.from(targets.values());
    if (targetList.length > 0) {
      const { data: bookings, error: bookingError } = await supabase
        .from('consult_bookings')
        .select('email')
        .in('email', targetList.map(t => t.email));
      if (bookingError) {
        // 予約テーブルが無い環境では除外なしで続行（承認待ちに残す）
        console.warn('consult_bookings の取得に失敗（除外なしで続行）:', bookingError.message);
      } else {
        for (const b of bookings ?? []) {
          const e = normalizeEmail(b.email);
          if (e) booked.add(e);
        }
      }
    }

    let pendingCreated = 0;
    let skipped = 0;
    const nowIso = new Date().toISOString();

    for (const target of targetList) {
      if (booked.has(target.email)) {
        skipped++;
        await supabase
          .from('ai_generations')
          .update({ followup_status: 'skipped', followup_error: '診断予約済みのため見送り' })
          .eq('id', target.id);
        continue;
      }
      const { error: updError } = await supabase
        .from('ai_generations')
        .update({ followup_status: 'pending', followup_pending_at: nowIso, followup_error: null })
        .eq('id', target.id);
      if (updError) {
        console.error('フォロー承認待ちの作成に失敗:', updError.message);
        continue;
      }
      pendingCreated++;
    }

    // 同一アドレスの古いシートは見送り（新しい1件にまとめたため）
    if (duplicateIds.length > 0) {
      await supabase
        .from('ai_generations')
        .update({ followup_status: 'skipped', followup_error: '同一アドレスの新しいシートにまとめたため見送り' })
        .in('id', duplicateIds);
    }

    // 未通知の承認待ちがあれば、事務局（生島さん）へ承認依頼を送る。
    // 送信に失敗したら notified_at を立てないので、翌日また試す（毎日は送らない）。
    let notified = false;
    const { data: pendingRows, error: pendingError } = await supabase
      .from('ai_generations')
      .select('id, title, creator_name, contact_email, created_at, followup_notified_at')
      .eq('followup_status', 'pending')
      .order('created_at', { ascending: true })
      .limit(100);
    if (pendingError) {
      console.error('承認待ち一覧の取得に失敗:', pendingError.message);
    } else if ((pendingRows ?? []).some(r => !r.followup_notified_at)) {
      const jst = (iso: string) =>
        new Intl.DateTimeFormat('ja-JP', {
          timeZone: 'Asia/Tokyo',
          year: 'numeric', month: '2-digit', day: '2-digit',
          hour: '2-digit', minute: '2-digit',
        }).format(new Date(iso)) + ' JST';
      const items: AiFollowupApprovalItem[] = (pendingRows ?? []).map(r => ({
        name: r.creator_name,
        title: r.title,
        email: String(r.contact_email ?? ''),
        submittedAt: jst(String(r.created_at ?? '')),
      }));
      const result = await sendAiFollowupApprovalRequestEmail(items);
      notified = result.success;
      if (!result.success) {
        console.error('承認依頼メールの送信に失敗:', result.error);
      } else {
        await supabase
          .from('ai_generations')
          .update({ followup_notified_at: new Date().toISOString() })
          .eq('followup_status', 'pending');
      }
    }

    return NextResponse.json({
      ok: true,
      candidates: targetList.length,
      pendingCreated,
      skipped,
      notified,
    });
  } catch (err) {
    console.error('API /cron/ai-sheet-followup error:', err);
    return NextResponse.json({ ok: false, error: 'cron実行中にエラーが発生しました' }, { status: 500 });
  }
}

/** followup_status 列が未追加（マイグレーション未実行）かを判定する */
function isMissingFollowupColumn(error: { code?: string; message?: string }): boolean {
  const msg = error.message || '';
  return (
    error.code === '42703' ||
    error.code === 'PGRST204' ||
    ((error.code === '42P01' || error.code === 'PGRST205') && /ai_generations/.test(msg)) ||
    (/followup_status/.test(msg) && /column|does not exist|could not find/i.test(msg))
  );
}
