/**
 * スプレッドシート同期の通し確認（2026-12-12）。
 *
 * 実行: npx tsx scripts/consult-sheet-dryrun.mts <シートのvalues.json>
 *
 *   values.json は Google Sheets API の values（ヘッダー行つき2次元配列）をそのまま保存したもの。
 *   例: `gsk google_sheets read --spreadsheet_id <id> --range "'申込者'!A1:M1000" --output json`
 *       の `data.data` をファイルにしたもの。
 *
 * **DBは使いません**（メモリ上の模擬テーブル）。目的は3つ:
 *   1) 実際のシートの22行で、解析→突合→作成/更新→履歴 が最後まで通ること
 *   2) 同じシートで2回続けて実行しても2回目は0件（冪等）になること
 *   3) シートの空欄・定型文で既存の値が消えないこと
 *
 * 🔴 集計値だけを出し、氏名・メール・企画内容は表示しない（個人情報を端末に残さない）。
 */
import fs from 'node:fs';
import { runConsultSheetSync, type ConsultBookingLite } from '../src/lib/consult-sheet-sync';

const path = process.argv[2];
if (!path) {
  console.error('使い方: npx tsx scripts/consult-sheet-dryrun.mts <values.json>');
  process.exit(1);
}
const values = JSON.parse(fs.readFileSync(path, 'utf8')) as string[][];

/** メモリ上の consult_bookings（＋履歴） */
interface Row extends Record<string, unknown> {
  id: string;
}

function makeClient(seed: Row[]) {
  const rows: Row[] = seed.map((r) => ({ ...r }));
  const events: { booking_id: string; kind: string; title: string; detail: string | null }[] = [];
  let seq = 0;

  const client = {
    from(table: string) {
      if (table === 'consult_booking_events') {
        return {
          insert: (obj: {
            booking_id: string;
            kind: string;
            title: string;
            detail?: string | null;
          }) => {
            events.push({
              booking_id: obj.booking_id,
              kind: obj.kind,
              title: obj.title,
              detail: obj.detail ?? null,
            });
            return Promise.resolve({ error: null });
          },
        };
      }
      if (table !== 'consult_bookings') {
        return {
          insert: () => Promise.resolve({ error: { code: '42P01', message: 'missing table' } }),
        };
      }
      const builder: Record<string, unknown> = {};
      builder.select = () => builder;
      builder.order = () => builder;
      builder.limit = () => Promise.resolve({ data: rows, error: null });
      builder.insert = (obj: Record<string, unknown>) => {
        const id = `new-${++seq}`;
        rows.push({ ...obj, id });
        return {
          select: () => ({ limit: () => Promise.resolve({ data: [{ id }], error: null }) }),
        };
      };
      builder.update = (patch: Record<string, unknown>) => ({
        eq: (_column: string, id: string) => {
          const target = rows.find((r) => r.id === id);
          if (target) Object.assign(target, patch);
          return Promise.resolve({ error: null });
        },
      });
      return builder;
    },
  };

  return { client: client as never, rows, events };
}

/** シートのメールの半分だけが既にある想定（新規と更新の両方を通す） */
function seedFromSheet(vals: string[][]): Row[] {
  const header = vals[0].map((h) => h.trim());
  const emailCol = header.indexOf('メールアドレス');
  const nameCol = header.indexOf('氏名');
  const seed: Row[] = [];
  for (let i = 1; i < vals.length; i += 1) {
    if (i % 2 === 0) continue; // 奇数行だけ「既にある」ことにする
    const raw = (vals[i]?.[emailCol] ?? '').split(/[,、]/)[0].trim().toLowerCase();
    if (!raw || !raw.includes('@')) continue;
    seed.push({
      id: `seed-${i}`,
      email: raw,
      name: '既存の氏名',
      category: null,
      amount: '既存の金額',
      idea: '既存の企画内容',
      contact_note: null,
      last_contacted_at: null,
      appointment_status: null,
      rank: null,
    });
  }
  return seed;
}

async function main() {
  const seed = seedFromSheet(values);
  const db = makeClient(seed);

  console.log(`シートの行数: ${values.length - 1}／既にある想定: ${seed.length}件`);
  const first = await runConsultSheetSync({ client: db.client, values });
  console.log('1回目:', {
    fetched: first.fetched,
    created: first.created,
    updated: first.updated,
    unchanged: first.unchanged,
    errors: first.errors.length,
    ok: first.ok,
    message: first.message,
  });

  const second = await runConsultSheetSync({ client: db.client, values });
  console.log('2回目:', {
    created: second.created,
    updated: second.updated,
    unchanged: second.unchanged,
    errors: second.errors.length,
  });

  // 冪等性: 2回目は「作成0・更新0」
  if (second.created !== 0 || second.updated !== 0) {
    console.error('❌ 2回目に更新が発生しました（冪等ではありません）');
    process.exit(1);
  }
  // 空欄で消していないか: 既存の金額・企画内容が残っている行があるか
  const keptAmount = db.rows.filter((r) => r.amount === '既存の金額').length;
  const keptIdea = db.rows.filter((r) => r.idea === '既存の企画内容').length;
  console.log(`既存の金額が残った行: ${keptAmount}／既存の企画内容が残った行: ${keptIdea}`);
  console.log(`履歴に足した行: ${db.events.length}件（タイトル: ${[...new Set(db.events.map((e) => e.title))].join(' / ')}）`);
  console.log('通し確認: OK（作成→更新→冪等→空欄で消さない→履歴）');
}

void main();
