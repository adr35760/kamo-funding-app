import { NextResponse } from 'next/server';
import { isSheetsConfigured } from '@/lib/google-sheets';
import { getLastSheetSyncRun, recordSheetSyncRun, runConsultSheetSync } from '@/lib/consult-sheet-sync';

/**
 * POST /api/admin/consult/sync
 *
 * 管理画面「相談（/consult）」タブの **「今すぐ同期」**（2026-12-12 t iku依頼）。
 *
 * 使いどころ: 鍵を入れた直後・シートを直した直後に、その場で結果を見たいとき。
 * 中身は cron（/api/cron/sheet-sync）と同じ処理。
 *
 * 🔴 シートは読むだけ。書き込み・削除はしない（アプリ側の申込を消さない）。
 * 🔴 鍵が未設定なら { ok:true, skipped:'no_credentials' } を返す（何もしない）。
 *
 * GET は「最後にいつ・どんな結果だったか」だけを返す（画面の「最終同期」表示用）。
 *
 * 保護: /api/admin/* は src/middleware.ts の認証で守られている。
 */

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const maxDuration = 300;

export async function POST() {
  if (!isSheetsConfigured()) {
    return NextResponse.json({
      ok: true,
      skipped: 'no_credentials',
      message:
        'GOOGLE_SA_JSON が未設定のため、シートは読み込んでいません（サイトへの影響はありません）',
    });
  }

  const result = await runConsultSheetSync();
  await recordSheetSyncRun(result, 'manual');

  // 🔴 シート未共有・API無効は「設定待ち」であってアプリの障害ではない。
  //    500 にすると画面が「壊れた」と読むため、200 で理由を返す。
  return NextResponse.json(result, { status: 200 });
}

export async function GET() {
  const last = await getLastSheetSyncRun();
  return NextResponse.json({ ok: true, configured: isSheetsConfigured(), last });
}
