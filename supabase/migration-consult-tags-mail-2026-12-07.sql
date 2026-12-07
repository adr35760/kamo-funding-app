-- ============================================================
-- 相談の「参加区分」と「メールを送った記録」を残す欄を追加（2026-12-07 t iku 依頼）
--
--   目的:
--     /admin の「相談（/consult）」タブで、
--       1) その人が 説明会／セミナー／交流会 のどれに参加したかをボタンで記録する
--       2) その画面から案内メールを送り、いつ送ったかを残す
--     いまは参加の記録も送信の履歴もどこにも残らず、Gmailを行き来して手で送っている。
--
--   🔴 追加するのは3列だけ。すべて既存の行に影響しません。
--      event_tags は not null ですが、既存の行は default '{}'（＝参加記録なし）で埋まります。
--
--   🔴 何度実行しても増えません（add column if not exists / create index if not exists）。
--      制約も「消してから付け直す」形なので、2回目以降もエラーになりません。
--
--   🔴 RLS は既存のまま（新しいポリシーは作りません）。
--      読み書きはサーバー側の service role のみです。
--
--   🔴 実行しなくても、サイトの表示・/consult の送信・管理画面の一覧は動きます。
--      ただし参加ボタンとメール送信は「まだDBにありません」と表示され、押せません。
--
--   列の意味:
--     event_tags        … 参加区分。'説明会' / 'セミナー' / '交流会' を**複数**入れられる配列。
--                         参加していない人は '{}'（空）。1本の相談で複数の会に参加することもある。
--     last_contacted_at … 最後にこの画面からメールを送った日時。未送信は NULL。
--     contact_note      … 連絡メモ（自由記入・2000文字まで）。電話した、返信待ち、など。
--   値のチェックは管理画面の更新API（サーバー側）で行います。
-- ============================================================


-- ------------------------------------------------------------
-- 1) consult_bookings に3列を足す
-- ------------------------------------------------------------
ALTER TABLE public.consult_bookings
  ADD COLUMN IF NOT EXISTS event_tags text[] NOT NULL DEFAULT '{}'::text[];

ALTER TABLE public.consult_bookings
  ADD COLUMN IF NOT EXISTS last_contacted_at timestamptz;

ALTER TABLE public.consult_bookings
  ADD COLUMN IF NOT EXISTS contact_note text;


-- ------------------------------------------------------------
-- 2) 参加区分は3つ以外を入れさせない（APIの検証と同じ値をDBでも守る）
--    消してから付け直すので、2回実行してもエラーになりません。
-- ------------------------------------------------------------
ALTER TABLE public.consult_bookings
  DROP CONSTRAINT IF EXISTS consult_bookings_event_tags_check;

ALTER TABLE public.consult_bookings
  ADD CONSTRAINT consult_bookings_event_tags_check
  CHECK (event_tags <@ ARRAY['説明会', 'セミナー', '交流会']::text[]);


-- ------------------------------------------------------------
-- 3) 列の意味をDBにも書いておく（管理画面の外から見ても分かるように）
-- ------------------------------------------------------------
COMMENT ON COLUMN public.consult_bookings.event_tags IS
  '参加した会の区分（複数可）: 説明会 / セミナー / 交流会。空配列は参加記録なし（2026-12-07 追加）';
COMMENT ON COLUMN public.consult_bookings.last_contacted_at IS
  '管理画面から最後にメールを送った日時。未送信は NULL（2026-12-07 追加）';
COMMENT ON COLUMN public.consult_bookings.contact_note IS
  '連絡メモ（自由記入・2000文字まで）。電話した・返信待ち など（2026-12-07 追加）';


-- ------------------------------------------------------------
-- 4) 索引（「参加者だけ」の絞り込みと、最後に連絡した順の並べ替え用）
-- ------------------------------------------------------------
CREATE INDEX IF NOT EXISTS consult_bookings_event_tags_idx
  ON public.consult_bookings USING GIN (event_tags);

CREATE INDEX IF NOT EXISTS consult_bookings_last_contacted_at_idx
  ON public.consult_bookings (last_contacted_at);


-- 確認（任意）: 3列そろったかを見る
--   select column_name, data_type
--     from information_schema.columns
--    where table_name = 'consult_bookings'
--      and column_name in ('event_tags', 'last_contacted_at', 'contact_note')
--    order by column_name;
