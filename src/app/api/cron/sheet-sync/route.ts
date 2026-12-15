import { NextRequest, NextResponse } from 'next/server';
import { isSheetsConfigured } from '@/lib/google-sheets';
import { recordSheetSyncRun, runConsultSheetSync } from '@/lib/consult-sheet-sync';

/**
 * GET /api/cron/sheet-sync
 *
 * Googleスプレッドシート「申込者」タブの内容を、管理画面の「相談（/consult）」一覧へ
 * 反映する cron（2026-12-12 t iku依頼）。
 *
 * 実行頻度: vercel.json で **1日1回 23:00 UTC（＝8:00 JST）**。
 *   🔴 このプロジェクトは毎時（`0 * * * *`）を書くとデプロイが失敗する（2026-12-04 実測）。
 *   すぐ確認したいときは管理画面「相談」タブの **「今すぐ同期」**（/api/admin/consult/sync）。
 *
 * 🔴 **シートは読むだけ**。書き込み・削除はしない。
 * 🔴 鍵（GOOGLE_SA_JSON）が無いときは、認証より前に 200 で「何もしない」を返す
 *    （何も触らないので安全。鍵を入れた瞬間から動き出す）。
 * 🔴 シートがまだ共有されていない・Sheets API が無効のときは、
 *    **その理由を message に入れて ok:false で返す**（何をすれば直るかが分かるように）。
 *    サイトの表示には一切影響しない。
 *
 * 処理の中身は src/lib/consult-sheet-sync.ts。
 */

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const maxDuration = 300;

export async function GET(request: NextRequest) {
  const isProd = process.env.NODE_ENV === 'production';
  const cronSecret = process.env.CRON_SECRET;

  // 🔴 鍵が無いときは、認証より先に「何もしない」を返す
  if (!isSheetsConfigured()) {
    return NextResponse.json({
      ok: true,
      skipped: 'no_credentials',
      message:
        'GOOGLE_SA_JSON が未設定のため、シートは読み込んでいません（サイトへの影響はありません）',
    });
  }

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

  const result = await runConsultSheetSync();
  await recordSheetSyncRun(result, 'cron');

  // ?debug=1 のときだけ、Googleが返した短い理由も返す（切り分け用。鍵は含まれない）
  const debug = request.nextUrl.searchParams.get('debug') === '1';
  const body = debug ? result : { ...result, detail: undefined };

  return NextResponse.json(body, { status: result.ok ? 200 : 500 });
}
