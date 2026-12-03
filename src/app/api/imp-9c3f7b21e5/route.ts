import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase-admin';

/**
 * 一時的な取り込み用エンドポイント（2026-12-04 PMが過去申込を復元するためだけに作成）。
 * 使い終わったらこのディレクトリごと削除する。パスは推測不可・独自ヘッダのトークン必須。
 */
export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const TOKEN = 'imp_7c1f9a4e5b2d4a86';

interface Row {
  name: string; gender: string; status: string; age: number;
  email: string; idea: string; amount: string; created_at: string;
}

export async function POST(request: NextRequest) {
  if (request.headers.get('x-import-token') !== TOKEN) {
    return NextResponse.json({ ok: false }, { status: 404 });
  }
  const body = (await request.json().catch(() => ({}))) as { rows?: Row[] };
  const rows = Array.isArray(body.rows) ? body.rows : [];
  if (rows.length === 0) return NextResponse.json({ ok: false, error: 'no rows' }, { status: 400 });

  const supabase = getSupabaseAdmin();
  const { data: existing, error: readError } = await supabase.from('consult_bookings').select('email');
  if (readError) return NextResponse.json({ ok: false, error: readError.message }, { status: 500 });
  const have = new Set((existing ?? []).map((r: { email: string }) => r.email));

  const insertable = rows
    .filter(r => r && r.email && !have.has(r.email))
    .map(r => ({
      name: String(r.name).slice(0, 200),
      gender: String(r.gender),
      status: String(r.status),
      age: Number(r.age),
      email: String(r.email).slice(0, 200),
      idea: String(r.idea).slice(0, 2000),
      amount: String(r.amount).slice(0, 100),
      source: 'consult',
      created_at: r.created_at,
    }));

  if (insertable.length === 0) return NextResponse.json({ ok: true, inserted: 0, skipped: rows.length });

  const { error } = await supabase.from('consult_bookings').insert(insertable);
  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true, inserted: insertable.length, skipped: rows.length - insertable.length });
}
