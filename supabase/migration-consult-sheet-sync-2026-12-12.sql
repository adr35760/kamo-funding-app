-- ============================================================
-- Googleスプレッドシート「申込者」→ 管理画面の相談一覧 同期（2026-12-12 t iku依頼）
--
--   1) consult_bookings に「ランク」列を足す（シートのランクを写す先）
--   2) 同期の実行結果を残す表 sheet_sync_runs を作る
--      （管理画面に「最終同期: 12/13 8:00／更新3件」と出すため）
--
--   何度実行しても増えません（if not exists）。
--   🔴 RLSは有効にし、ポリシーは作りません（読み書きはサーバーの service role のみ）。
--   🔴 既存の行・列には触りません（列を足すだけ）。
-- ============================================================

ALTER TABLE public.consult_bookings ADD COLUMN IF NOT EXISTS rank text;

CREATE TABLE IF NOT EXISTS public.sheet_sync_runs (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ran_at      timestamptz NOT NULL DEFAULT now(),
  ok          boolean     NOT NULL DEFAULT true,
  triggered_by text,                      -- cron（毎朝8時）／manual（今すぐ同期）
  fetched     integer,                    -- シートのデータ行数
  created     integer,                    -- 新規作成
  updated     integer,                    -- 更新（1件でも変われば1）
  unchanged   integer,                    -- 変わらなかった件数
  error_count integer,
  message     text,                       -- 画面に出す短い説明
  reason      text,                       -- api_disabled / not_shared など
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS sheet_sync_runs_ran_at_idx
  ON public.sheet_sync_runs (ran_at DESC);

ALTER TABLE public.sheet_sync_runs ENABLE ROW LEVEL SECURITY;

COMMENT ON TABLE public.sheet_sync_runs IS
  'スプレッドシート同期の実行結果（管理画面の「最終同期」表示用）。書き込みは service role のみ';
