/**
 * スプレッドシート同期の自己テスト（2026-12-12）。
 *
 * 実行: npx tsx scripts/consult-sheet-selftest.mts
 *   → 実シートを読まずに、**実際のシートの形**（2026-12-12時点の22行）をもとに
 *     解析・突合・差分・冪等性を確かめる。
 *
 * 🔴 本物の個人情報は入れない（氏名・メールはテスト用のダミー）。
 *    値の形だけ実物に合わせる（複数メール・（未入力）・短い行・全角スペース）。
 */
import assert from 'node:assert/strict';
import {
  cleanCell,
  desiredValues,
  diffBooking,
  mapStateToStatus,
  normalizeEmail,
  parseSheetDateTime,
  parseSheetValues,
  splitEmails,
  summarizeChanges,
  type ConsultBookingLite,
} from '../src/lib/consult-sheet-sync';

const HEADER = [
  '氏名',
  '状態',
  '申込日時',
  '種別',
  'カテゴリ',
  '希望金額',
  'メールアドレス',
  '電話番号',
  '企画内容',
  'ランク',
  'メモ',
  '送信回数',
  '最終送信日時',
];

function sheet(): string[][] {
  return [
    HEADER,
    // 1) ふつうの行
    [
      '山田 太郎',
      '面談予定あり',
      '2026-12-10 01:15',
      '無料個別診断45分',
      '個人の夢や挑戦',
      '（未入力）',
      'Taro@Example.com ',
      '',
      '（企画・その他の相談事項の記入はありません）',
      'A',
      '',
      '2',
      '2026-12-10 01:20',
    ],
    // 2) 複数メール（実際のシートにある形）
    [
      '鈴木 花子',
      '面談済み',
      '2026-12-03 21:54',
      '事業資金づくり診断',
      '新規事業',
      '500万円\n1000万',
      'hanako@example.com, hanako2@example.com',
      '',
      '旅行ツアーをやりたい',
      '9',
      '要フォロー',
      '9',
      '2026-12-11 21:47',
    ],
    // 3) メールが空（飛ばす）
    ['佐藤', '日程調整中', '2026-12-09 10:00', 'LP相談', 'その他', '', '', '090', '相談', '', '', '0', ''],
    // 4) 短い行（最終送信日時が無い）
    ['高橋', '日程調整中', '2026-11-30 17:53', 'LP相談', '', '', 'takahashi@example.com', '', '資金づくり'],
    // 5) 状態が未知
    ['田中', '保留中', '', '', '', '', 'tanaka@example.com', '', '', '', '', '', ''],
  ];
}

const parsed = parseSheetValues(sheet());
assert.equal(parsed.fetched ?? undefined, undefined); // ParseResult には fetched は無い（型の確認）
assert.equal(parsed.rows.length, 4, 'メールのある4行だけ拾う');
assert.equal(parsed.skippedNoEmail, 1, 'メールの無い行は飛ばす');
assert.deepEqual(parsed.missingHeaders, [], '見出しは全部ある');

const [yamada, suzuki, takahashi, tanaka] = parsed.rows;

// --- 正規化 ---
assert.equal(normalizeEmail(' Taro@Example.COM '), 'taro@example.com');
assert.equal(normalizeEmail(''), null);
assert.deepEqual(splitEmails('a@x.com, b@y.com'), ['a@x.com', 'b@y.com']);
assert.deepEqual(splitEmails('a@x.com、a@x.com'), ['a@x.com']);
assert.equal(cleanCell('　山田　太郎　'), '山田　太郎', '前後の全角スペースは落とす・途中は残す');

// --- 空欄・定型文は入れない ---
assert.equal(yamada.category, '個人の夢や挑戦');
const desiredYamada = desiredValues(yamada);
assert.equal(desiredYamada.amount, undefined, '「（未入力）」は空欄扱い＝上書きしない');
assert.equal(desiredYamada.idea, undefined, '定型文は空欄扱い＝既存の企画内容を消さない');
assert.equal(desiredYamada.rank, 'A');
assert.equal(desiredYamada.appointment_status, '予約済');
assert.equal(desiredYamada.name, '山田 太郎');

// --- 状態の変換 ---
assert.equal(mapStateToStatus('面談予定あり'), '予約済');
assert.equal(mapStateToStatus('面談済み'), '実施');
assert.equal(mapStateToStatus('日程調整中'), undefined, '日程調整中は触らない（予約済に見せない）');
assert.equal(mapStateToStatus('保留中'), undefined);

// --- 日時（JSTとして読む） ---
assert.equal(parseSheetDateTime('2026-12-11 04:20'), '2026-12-10T19:20:00.000Z');
assert.equal(parseSheetDateTime('2026/12/11 4:20'), '2026-12-10T19:20:00.000Z');
assert.equal(parseSheetDateTime('2026-12-11'), '2026-12-10T15:00:00.000Z');
assert.equal(parseSheetDateTime('2026-12-11T04:20:00+09:00'), '2026-12-10T19:20:00.000Z');
assert.equal(parseSheetDateTime(''), null);
assert.equal(parseSheetDateTime('12/11'), null);

// --- 差分（変わった項目だけ patch） ---
const existing: ConsultBookingLite = {
  id: 'b1',
  email: 'taro@example.com',
  name: '山田 太郎',
  category: '個人の夢や挑戦',
  amount: '300万円',
  idea: '既存の企画内容',
  contact_note: null,
  last_contacted_at: '2026-12-09T16:20:00.000Z',
  appointment_status: null,
  rank: null,
};
const diff = diffBooking(existing, desiredYamada, { rankAvailable: true });
assert.deepEqual(Object.keys(diff.patch).sort(), ['appointment_status', 'rank']);
assert.deepEqual(diff.changed.sort(), ['ランク', '状態'].sort());
assert.equal(diff.patch.amount, undefined, 'シートが空欄なら既存の金額を消さない');
assert.equal(diff.patch.idea, undefined, 'シートが定型文なら既存の企画内容を消さない');
assert.equal(summarizeChanges(diff.changed), 'ランク・状態を更新');

// --- ランク列が無いDBではランクを触らない ---
const diffNoRank = diffBooking(existing, desiredYamada, { rankAvailable: false });
assert.equal('rank' in diffNoRank.patch, false);
assert.deepEqual(diffNoRank.patch, { appointment_status: '予約済' });

// --- 日時は「同じ瞬間」なら変更なし（書式が違っても） ---
const diffSame = diffBooking(
  { ...existing, appointment_status: '予約済', rank: 'A' },
  desiredYamada,
  { rankAvailable: true }
);
assert.deepEqual(diffSame.patch, {}, '2回目は何も更新しない（冪等）');

// --- 複数メールの行 ---
assert.deepEqual(suzuki.emails, ['hanako@example.com', 'hanako2@example.com']);
assert.equal(suzuki.rank, '9');
assert.equal(suzuki.note, '要フォロー');

// --- 短い行でも落ちない ---
assert.equal(takahashi.name, '高橋');
assert.equal(takahashi.lastSentAtIso, null);
assert.equal(takahashi.amount, '');
assert.equal(takahashi.state, '日程調整中');
assert.equal(desiredValues(takahashi).appointment_status, undefined);

// --- 未知の状態は何も入れない ---
assert.deepEqual(desiredValues(tanaka), { name: '田中' });

// --- 見出しが違えば missingHeaders に出る ---
const bad = parseSheetValues([['名前', 'メール'], ['x', 'x@example.com']]);
assert.ok(bad.missingHeaders.includes('メールアドレス'));
assert.ok(bad.missingHeaders.includes('状態'));

// --- 空シート ---
assert.equal(parseSheetValues([]).rows.length, 0);

console.log('consult-sheet-sync selftest: OK（解析・正規化・状態変換・日時・差分・冪等性・見出し）');
