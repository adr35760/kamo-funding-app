import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase-admin';
import { sendConsultConfirmationEmail, sendConsultAdminNotification } from '@/lib/email';
import { validateConsult, type ConsultInput, type ConsultValue } from '@/lib/consult-shared';

/**
 * POST /api/consult
 *
 * トップページ（LP仕様書 v1.1 §10）の主要CV＝無料診断フォームの送信先。
 *
 * 🔴 設計方針（PM指定 2026-10-27）:
 *   1. **サーバー側でも必須検証する**。ブラウザの required は外せるので、
 *      クライアントの検証だけでは「必須」の意味が無い。
 *   2. **DBは任意**。`consult_requests` テーブルが未作成でも、メールは必ず送る。
 *      保存失敗でリードを落とさない（エラーはログに残す）。
 *   3. 送信は「サンキューメール（申込者）」＋「営業アラート」の2通。
 *      両方失敗した時だけエラーを返す（＝申込が消えたことを黙って成功にしない）。
 *
 * 🔴 2026-12-07 t iku依頼「無料個別相談が入ったら、この表の形式で分かるようにしてほしい」:
 *   トップ／LPフォームの申込も **consult_bookings に二重書き**する。
 *   - これまで consult_requests にしか入らず、管理画面の「相談（/consult）」一覧と
 *     ダッシュボードのファネルに出ていなかった（LP経由の申込が見えない）。
 *   - 一覧・集計の正は consult_bookings。consult_requests への保存は残す（メール突合の履歴）。
 *   - 同じメールが既に consult_bookings にあるときは追加しない（/consult で申し込んだ人が
 *     トップのフォームも出した場合に2行になるのを防ぐ）。
 *   - 保存失敗は例外にしない。メール送信は必ず続行する（従来方針）。
 *   - 🔴 メールの文面・宛先は一切変えない。
 */

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

interface SaveResult {
  saved: boolean;
  /** 既に同じメールの申込があるので追加しなかった（重複防止） */
  duplicated?: boolean;
  error?: string;
}

/**
 * consult_requests への保存。**失敗しても例外を投げない**。
 * テーブル未作成・環境変数未設定・接続障害のいずれも「保存できなかった」として扱い、
 * 呼び出し側はメール送信へ進む。
 */
async function saveConsultRequest(
  value: ConsultValue,
  meta: { userAgent: string; ip: string | null }
): Promise<SaveResult> {
  try {
    // getSupabaseAdmin() は環境変数が無いとクエリを投げる前に例外を投げる。
    // そのためクライアント生成自体を try の中に入れる（外に置くと 500 で全体が落ちる）。
    const supabase = getSupabaseAdmin();
    const { error } = await supabase.from('consult_requests').insert({
      name: value.name,
      email: value.email,
      phone: value.phone || null,
      category: value.category,
      summary: value.summary,
      agree: true,
      source: value.source,
      entrance: value.entrance,
      user_agent: meta.userAgent.slice(0, 500),
      ip: meta.ip,
    });

    if (error) {
      console.error('[api/consult] DB保存に失敗（メール送信は継続）:', error.message);
      return { saved: false, error: error.message };
    }
    return { saved: true };
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    console.error('[api/consult] DB保存に失敗（メール送信は継続）:', message);
    return { saved: false, error: message };
  }
}

/** 突合キー（大文字小文字・前後の空白を無視） */
function emailKey(email: string): string {
  return email.trim().toLowerCase();
}

/** LIKE のワイルドカード（% _ \）を含むか。含むときは ilike での照合をしない */
function hasLikeWildcard(value: string): boolean {
  return /[%_\\]/.test(value);
}

/**
 * 同じメールの申込が consult_bookings に既にあるか。
 * 読めなかったときは false（＝追加を試みる）。重複より「記録が入らない」ほうが困るため、
 * 判定に失敗しても保存は止めない（万一2行になっても一覧で見て消せる）。
 */
async function hasBookingWithEmail(
  supabase: ReturnType<typeof getSupabaseAdmin>,
  email: string
): Promise<boolean> {
  const key = emailKey(email);
  const raw = email.trim();
  if (!key) return false;
  const candidates = key === raw ? [key] : [key, raw];
  for (const candidate of candidates) {
    const { data, error } = await supabase
      .from('consult_bookings')
      .select('id')
      .eq('email', candidate)
      .limit(1);
    if (error) throw new Error(error.message);
    if ((data ?? []).length > 0) return true;
  }
  // 大文字小文字が混ざって保存されている場合（例: Taro@Example.com）
  if (!hasLikeWildcard(key)) {
    const { data, error } = await supabase
      .from('consult_bookings')
      .select('id')
      .ilike('email', key)
      .limit(1);
    if (error) throw new Error(error.message);
    if ((data ?? []).length > 0) return true;
  }
  return false;
}

/**
 * トップ／LP の申込を consult_bookings にも保存する（2026-12-07）。
 *
 * 🔴 失敗しても例外を投げない（メール送信は必ず続行する）。
 * 🔴 同じメールが既にあるときは追加しない（/consult との二重登録を防ぐ）。
 * 🔴 列は一覧（ConsultBookingsPanel）とダッシュボードの集計が読む形に揃える:
 *    idea に申込内容、amount に希望金額、status は「これから挑戦したい」。
 *    年齢・性別・その他は未入力（null）。
 */
async function saveConsultBookingMirror(
  value: ConsultValue,
  meta: { userAgent: string; ip: string | null }
): Promise<SaveResult> {
  try {
    const supabase = getSupabaseAdmin();

    if (await hasBookingWithEmail(supabase, value.email)) {
      return { saved: false, duplicated: true };
    }

    const { error } = await supabase.from('consult_bookings').insert({
      name: value.name,
      email: value.email,
      category: value.category,
      idea: value.summary,
      amount: value.amount ?? '',
      source: value.source,
      status: 'これから挑戦したい',
      gender: null,
      age: null,
      other: null,
      created_at: new Date().toISOString(),
      user_agent: meta.userAgent.slice(0, 500),
      ip: meta.ip,
    });

    if (error) {
      console.error('[api/consult] consult_bookings への保存に失敗（メール送信は継続）:', error.message);
      return { saved: false, error: error.message };
    }
    return { saved: true };
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    console.error('[api/consult] consult_bookings への保存に失敗（メール送信は継続）:', message);
    return { saved: false, error: message };
  }
}

export async function POST(request: NextRequest) {
  let body: Partial<ConsultInput>;
  try {
    body = (await request.json()) as Partial<ConsultInput>;
  } catch {
    return NextResponse.json(
      { ok: false, errors: ['送信内容を読み取れませんでした。画面を再読み込みしてお試しください'] },
      { status: 400 }
    );
  }

  // 1) サーバー側の必須検証（クライアントと同じ規則を共有）
  const validated = validateConsult(body);
  if (!validated.ok) {
    return NextResponse.json({ ok: false, errors: validated.errors }, { status: 400 });
  }
  const value = validated.value;

  // 2) DB保存（任意・失敗しても続行）
  const userAgent = request.headers.get('user-agent') || '';
  const ip =
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    request.headers.get('x-real-ip') ||
    null;
  const save = await saveConsultRequest(value, { userAgent, ip });

  // 2b) 一覧・集計の正（consult_bookings）にも保存する（2026-12-07・重複は追加しない）
  const mirror = await saveConsultBookingMirror(value, { userAgent, ip });

  // 3) メール送信（サンキューメール＋営業アラート）
  const receivedAt = new Date().toLocaleString('ja-JP', { timeZone: 'Asia/Tokyo' });
  const mailInput = {
    name: value.name,
    email: value.email,
    phone: value.phone,
    category: value.category,
    summary: value.summary,
    entrance: value.entrance,
    source: value.source,
  };

  const [confirmation, notification] = await Promise.all([
    sendConsultConfirmationEmail(mailInput),
    sendConsultAdminNotification(mailInput, receivedAt),
  ]);

  if (!confirmation.success) {
    console.error('[api/consult] サンキューメール送信失敗:', confirmation.error);
  }
  if (!notification.success) {
    console.error('[api/consult] 営業アラート送信失敗:', notification.error);
  }

  /**
   * 成功条件: 保存できた、またはどちらかのメールが送れた。
   * 3つすべて失敗した時だけエラーを返す（黙って成功にするとリードが消える）。
   */
  const delivered =
    save.saved || mirror.saved || mirror.duplicated || confirmation.success || notification.success;
  if (!delivered) {
    return NextResponse.json(
      {
        ok: false,
        errors: [
          '送信に失敗しました。お手数ですが、時間をおいてもう一度お試しください（解決しない場合は info@local-creation.com までご連絡ください）',
        ],
      },
      { status: 502 }
    );
  }

  return NextResponse.json({
    ok: true,
    saved: save.saved,
    // 一覧（consult_bookings）に入ったか。duplicated は「同じメールが既にあるので追加せず」
    booked: mirror.saved,
    duplicated: Boolean(mirror.duplicated),
    confirmationSent: confirmation.success,
    notificationSent: notification.success,
  });
}
