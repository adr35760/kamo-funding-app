import type { Metadata } from 'next';
import { getSupabaseAdmin } from '@/lib/supabase-admin';
import styles from './page.module.css';

/**
 * 読み取り専用の閲覧ページ（2026-12-04 t iku 指示）
 *
 * /admin は Basic 認証が必要で、パスワードなしで中身を見たい、という依頼。
 * そのため認証はかけず、**推測できない長いパス**に置く（どこからもリンクしない）。
 *
 * 🔴 読み取り専用。削除・編集・CSV出力などの操作は一切置かない。
 * 🔴 noindex。検索エンジンには載せない（robots.txt に書くとパスが公開されるので、
 *    metadata の robots と next.config.js の X-Robots-Tag で指定する）。
 * 🔴 取得失敗を「0件」と書かない。テーブル未作成（42P01）は SQL 未実行として区別する。
 */

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: '相談・問い合わせ 閲覧（関係者用）',
  robots: { index: false, follow: false },
};

type ConsultRow = {
  id: string;
  created_at: string | null;
  name: string | null;
  email: string | null;
  status: string | null;
  age: number | null;
  amount: string | null;
  idea: string | null;
  /** 2026-12-04〜 */
  category: string | null;
  other: string | null;
  booked_at?: string | null;
};

type ContactRow = {
  id: string;
  created_at: string | null;
  kind: string | null;
  name: string | null;
  organization: string | null;
  email: string | null;
  phone: string | null;
  message: string | null;
  mentors: string | null;
};

type LoadResult<T> =
  | { state: 'ok'; rows: T[] }
  | { state: 'missing'; reason: string }
  | { state: 'error'; message: string };

function isMissingTable(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  if (error.code === '42P01') return true;
  const m = (error.message || '').toLowerCase();
  return m.includes('does not exist') || m.includes('could not find the table');
}

async function loadTable<T>(table: string): Promise<LoadResult<T>> {
  try {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from(table)
      .select('*')
      .order('created_at', { ascending: false })
      .limit(200);

    if (error) {
      if (isMissingTable(error)) {
        return { state: 'missing', reason: error.message };
      }
      console.error(`[inquiry-viewer] ${table} query error:`, error);
      return { state: 'error', message: error.message };
    }
    return { state: 'ok', rows: (data ?? []) as T[] };
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    console.error(`[inquiry-viewer] ${table} error:`, message);
    return { state: 'error', message };
  }
}

function formatJst(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('ja-JP', {
    timeZone: 'Asia/Tokyo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function text(value: string | null | undefined): string {
  const v = (value ?? '').trim();
  return v ? v : '—';
}

function StateNotice({ table, result }: { table: 'consult_bookings' | 'contact_inquiries'; result: LoadResult<unknown> }) {
  if (result.state === 'missing') {
    return (
      <div className={`${styles.notice} ${styles.missing}`}>
        <strong>テーブル未作成（SQL未実行）</strong>
        <br />
        保存先テーブル（{table}）がまだありません。0件ではありません。
        <br />
        Supabase の SQL Editor で <code>supabase/migration-inquiry-viewer-2026-12-04.sql</code> を実行すると表示されます。
      </div>
    );
  }
  if (result.state === 'error') {
    return (
      <div className={`${styles.notice} ${styles.error}`}>
        <strong>読み込みに失敗しました</strong>
        <br />
        {result.message}
      </div>
    );
  }
  return null;
}

export default async function InquiryViewerPage() {
  const [consult, contact] = await Promise.all([
    loadTable<ConsultRow>('consult_bookings'),
    loadTable<ContactRow>('contact_inquiries'),
  ]);

  const consultRows = consult.state === 'ok' ? consult.rows : [];
  const contactRows = contact.state === 'ok' ? contact.rows : [];
  // 予約済み列（booked_at）が未追加のときは「未予約」と断定しない
  const consultHasBookedAt = consultRows.length > 0 && 'booked_at' in consultRows[0];

  return (
    <main className={styles.page}>
      <div className={styles.head}>
        <h1>
          相談・問い合わせ 閲覧
          <span className={styles.badge}>読み取り専用</span>
        </h1>
        <p>
          「相談（/consult）」の申し込みと「問い合わせ（/contact）」の受付内容を新しい順に表示します（各最大200件）。
          このページから編集・削除はできません。
        </p>
      </div>

      <section className={styles.section}>
        <div className={styles.sectionHead}>
          <h2>相談（/consult）の申し込み</h2>
          {consult.state === 'ok' && <span className={styles.count}>{consultRows.length}件</span>}
        </div>
        <p className={styles.note}>日時・氏名・メール・カテゴリー・年齢・希望金額・企画内容・その他・予約済みか</p>

        {consult.state !== 'ok' && <StateNotice table="consult_bookings" result={consult} />}

        {consult.state === 'ok' && consultRows.length === 0 && (
          <p className={styles.empty}>まだ申し込みはありません。</p>
        )}

        {consult.state === 'ok' && consultRows.length > 0 && (
          <>
            {!consultHasBookedAt && (
              <div className={`${styles.notice} ${styles.missing}`}>
                予約済みを記録する列（booked_at）が未追加です。SQL未実行の可能性があります。
              </div>
            )}
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>日時</th>
                    <th>氏名</th>
                    <th>メール</th>
                    <th>カテゴリー</th>
                    <th>年齢</th>
                    <th>希望金額</th>
                    <th>企画内容</th>
                    <th>その他</th>
                    <th>予約</th>
                  </tr>
                </thead>
                <tbody>
                  {consultRows.map((row) => (
                    <tr key={row.id}>
                      <td data-label="日時">
                        <span className={styles.nowrap}>{formatJst(row.created_at)}</span>
                      </td>
                      <td data-label="氏名">
                        <span>{text(row.name)}</span>
                      </td>
                      <td data-label="メール">
                        <span>{text(row.email)}</span>
                      </td>
                      <td data-label="カテゴリー">
                        <span>{text(row.category)}</span>
                      </td>
                      <td data-label="年齢">
                        <span>{row.age ?? '—'}</span>
                      </td>
                      <td data-label="希望金額">
                        <span>{text(row.amount)}</span>
                      </td>
                      <td data-label="企画内容">
                        <span className={styles.long}>{text(row.idea)}</span>
                      </td>
                      <td data-label="その他">
                        <span className={styles.long}>{text(row.other)}</span>
                      </td>
                      <td data-label="予約">
                        <span className={row.booked_at ? undefined : styles.muted}>
                          {consultHasBookedAt ? (row.booked_at ? '予約済み' : '未予約') : '—'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>

      <section className={styles.section}>
        <div className={styles.sectionHead}>
          <h2>問い合わせ（/contact）の受付内容</h2>
          {contact.state === 'ok' && <span className={styles.count}>{contactRows.length}件</span>}
        </div>
        <p className={styles.note}>日時・種別・氏名・会社/組織・メール・電話・本文・希望メンター</p>

        {contact.state !== 'ok' && <StateNotice table="contact_inquiries" result={contact} />}

        {contact.state === 'ok' && contactRows.length === 0 && (
          <p className={styles.empty}>まだ問い合わせはありません。</p>
        )}

        {contact.state === 'ok' && contactRows.length > 0 && (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>日時</th>
                  <th>種別</th>
                  <th>氏名</th>
                  <th>会社・組織</th>
                  <th>メール</th>
                  <th>電話</th>
                  <th>本文</th>
                  <th>希望メンター</th>
                </tr>
              </thead>
              <tbody>
                {contactRows.map((row) => (
                  <tr key={row.id}>
                    <td data-label="日時">
                      <span className={styles.nowrap}>{formatJst(row.created_at)}</span>
                    </td>
                    <td data-label="種別">
                      <span>{text(row.kind)}</span>
                    </td>
                    <td data-label="氏名">
                      <span>{text(row.name)}</span>
                    </td>
                    <td data-label="会社・組織">
                      <span>{text(row.organization)}</span>
                    </td>
                    <td data-label="メール">
                      <span>{text(row.email)}</span>
                    </td>
                    <td data-label="電話">
                      <span className={styles.nowrap}>{text(row.phone)}</span>
                    </td>
                    <td data-label="本文">
                      <span className={styles.long}>{text(row.message)}</span>
                    </td>
                    <td data-label="希望メンター">
                      <span>{text(row.mentors)}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </main>
  );
}
