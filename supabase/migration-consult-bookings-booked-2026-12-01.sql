-- ============================================================
-- /consult（予約前アンケート）の保存先＋「予約済み」記録（2026-12-01 t iku 指示）
--
--   目的:
--     1) /consult からの申し込みを管理画面（/admin → 相談）で一覧できるようにする
--     2) 送信後にカレンダーで日時を選んだ人を「予約済み」として記録する
--
--   🔴 実行しなくてもアンケート送信・メール通知は動きます。
--      このSQLは「管理画面で見る／予約済みを記録する」ためのものです。
--
--   🔴 RLSを有効にし、ポリシーは作りません。
--      読み書きはサーバー側の service role のみ（anon からは触れません）。
--
--   🔴 何度実行しても増えません（既にある表・列には何もしません）。
--      まだ表を作っていない場合は、この1本で表ごと作られます。
-- ============================================================

CREATE TABLE IF NOT EXISTS public.consult_bookings (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name        text        NOT NULL,
  gender      text        NOT NULL,
  status      text        NOT NULL DEFAULT 'これから挑戦したい',
  age         integer     NOT NULL,
  email       text        NOT NULL,
  idea        text        NOT NULL,
  amount      text        NOT NULL,
  source      text        NOT NULL DEFAULT 'consult',
  user_agent  text,
  ip          text,
  created_at  timestamptz NOT NULL DEFAULT now()
);

-- 既に表がある場合の不足列を補う
ALTER TABLE public.consult_bookings
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'これから挑戦したい';
ALTER TABLE public.consult_bookings
  ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'consult';
ALTER TABLE public.consult_bookings
  ADD COLUMN IF NOT EXISTS user_agent text;
ALTER TABLE public.consult_bookings
  ADD COLUMN IF NOT EXISTS ip text;

-- 2026-12-01: カレンダーで日時を選んだ記録（完了画面の「予約しました」で入る）
ALTER TABLE public.consult_bookings
  ADD COLUMN IF NOT EXISTS booked_at timestamptz;

ALTER TABLE public.consult_bookings ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS consult_bookings_created_at_idx
  ON public.consult_bookings (created_at DESC);

COMMENT ON TABLE public.consult_bookings IS
  '予約前アンケート（/consult）。書き込みは service role のみ';
COMMENT ON COLUMN public.consult_bookings.booked_at IS
  '完了画面で「予約しました」が押された時刻（nullは未予約）';

-- 確認用（実行後にこの1行で 0件 かどうか見られます）
select count(*) as consult_bookings_rows from public.consult_bookings;
