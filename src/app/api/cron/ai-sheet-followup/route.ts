import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase-admin';
import { sendAiSheetFollowUpEmail } from '@/lib/email';
import { normalizeEmail, isValidEmail } from '@/lib/email-address';

/**
 * GET /api/cron/ai-sheet-followup
 *
 * AIシート（/ai-tool の「結果をKAMOに送信」）の提出者に、
 * 提出から3日後の朝にフォロー（リマインド）メールを **自動送信**する。
 *
 * 文面・方針は t iku 指示 2026-12-02（初谷さん向けの返信パターンをデフォルト化）:
 *  - シートを書いたあと、どこに迷いが出たかを1問だけ聞く
 *  - 15分だけオンラインで整理する提案
 *  - クラファン実施時期の話はしない
 *
 * 送らない条件:
 *  - contact_email が無い・形式が不正
 *  - 同じメールアドレスで **consult（無料診断）の予約が入っている**（人が既に動いている）
 *  - 既に送信済み（followup_sent_at が入っている）
 *  - 2026-12-03 より前の提出（機能開始前の過去データに一斉送信しない）
 *
 * 重複:
 *  - 同じメールアドレスで複数シートが出ている場合は **1通にまとめる**
 *    （新しいほうの案件名を使い、その人の未送信行すべてに送信済みを立てる）。
 *
 * 認証: Authorization: Bearer <CRON_SECRET>（Vercel Cron が自動付与）
 *       開発環境（NODE_ENV=development）のみシークレットなしを許可。
 *
 * 🔴 既存cron（/api/cron/reminders、/api/cron/survey-invites）には触れない。
 * 🔴 列（followup_sent_at）が無いときは **1通も送らず** needsMigration を返す。
 */
export const dynamic = 'force-dynamic';

/** 提出から何日後に送るか（変えるならここ1箇所） */
const FOLLOWUP_AFTER_DAYS = 3;

/**
 * 機能開始日。これより前のシートには送らない。
 * 過去のテスト送信（verify@example.com 等）に一斉送信しないための歯止め。
 */
const FOLLOWUP_SINCE = '2026-12-03T00:00:00+09:00';

/** 1回のcronで送る最大通数（Resendのレート対策） */
const MAX_PER_RUN = 50;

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
      .select('id, title, creator_name, contact_email, created_at, followup_sent_at')
      .is('followup_sent_at', null)
      .gte('created_at', FOLLOWUP_SINCE)
      .lte('created_at', cutoff.toISOString())
      .order('created_at', { ascending: true })
      .limit(MAX_PER_RUN);

    if (error) {
      if (isMissingFollowupColumn(error)) {
        // マイグレーション未実行。ここで止めないと毎日大量のエラーになる。
        return NextResponse.json({
          ok: true,
          needsMigration: true,
          message:
            'supabase/migration-ai-sheet-followup-2026-12-02.sql を実行すると、フォロー送信が始まります（未実行の間は1通も送りません）',
        });
      }
      return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
    }

    // 宛先ごとに1通へまとめる（同じ人が複数シートを出していても1通）
    type Target = { email: string; ids: string[]; title?: string; name?: string; createdAt: string };
    const targets = new Map<string, Target>();
    for (const row of rows ?? []) {
      const email = normalizeEmail(row.contact_email);
      if (!email || !isValidEmail(email)) continue;
      const key = email;
      const createdAt = String(row.created_at ?? '');
      const existing = targets.get(key);
      if (!existing) {
        targets.set(key, {
          email,
          ids: [row.id],
          title: row.title ?? undefined,
          name: row.creator_name ?? undefined,
          createdAt,
        });
        continue;
      }
      existing.ids.push(row.id);
      if (createdAt > existing.createdAt) {
        existing.createdAt = createdAt;
        existing.title = row.title ?? existing.title;
        existing.name = row.creator_name ?? existing.name;
      }
    }

    // 診断予約が既に入っている相手には送らない（メールは大文字小文字を無視して比較）
    const booked = new Set<string>();
    const emailTargets = Array.from(targets.values());
    const emails = emailTargets.map(t => t.email);
    if (emails.length > 0) {
      const { data: bookings, error: bookingError } = await supabase
        .from('consult_bookings')
        .select('email')
        .in('email', emails);
      if (bookingError) {
        // 予約テーブルが無い環境では除外なしで続行（送信自体は止めない）
        console.warn('consult_bookings の取得に失敗（除外なしで続行）:', bookingError.message);
      } else {
        for (const b of bookings ?? []) {
          const e = normalizeEmail(b.email);
          if (e) booked.add(e);
        }
      }
    }

    let sent = 0;
    let failed = 0;
    let skipped = 0;
    for (const target of emailTargets) {
      if (booked.has(target.email)) {
        skipped++;
        continue;
      }
      const result = await sendAiSheetFollowUpEmail(target.email, {
        name: target.name,
        title: target.title,
      });
      if (!result.success) {
        failed++;
        // 送信済みにはせず、理由だけ残す（翌日また試す）
        await supabase
          .from('ai_generations')
          .update({ followup_error: (result.error || 'unknown error').slice(0, 500) })
          .in('id', target.ids);
        continue;
      }
      sent++;
      await supabase
        .from('ai_generations')
        .update({ followup_sent_at: new Date().toISOString(), followup_error: null })
        .in('id', target.ids);
    }

    return NextResponse.json({
      ok: true,
      candidates: targets.size,
      sent,
      failed,
      skipped,
    });
  } catch (err) {
    console.error('API /cron/ai-sheet-followup error:', err);
    return NextResponse.json({ ok: false, error: 'cron実行中にエラーが発生しました' }, { status: 500 });
  }
}

/** followup_sent_at 列が未追加（マイグレーション未実行）かを判定する */
function isMissingFollowupColumn(error: { code?: string; message?: string }): boolean {
  const msg = error.message || '';
  return (
    error.code === '42703' ||
    error.code === 'PGRST204' ||
    ((error.code === '42P01' || error.code === 'PGRST205') && /ai_generations/.test(msg)) ||
    (/followup_sent_at/.test(msg) && /column|does not exist|could not find/i.test(msg))
  );
}
