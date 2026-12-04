-- ============================================================
-- 予約の実データ取得（Googleカレンダー → DB）と申込の突合（2026-12-04 t iku 承認）
--
--   目的:
--     1) Googleカレンダーの予約（生島個別ミーティング）を DB に写す
--        → appointment_bookings（cron /api/cron/appointments が毎時埋める）
--     2) /consult の申込（consult_bookings）と突き合わせて、
--        「日程まで入った人」を**推測ではなく実データ**で見分ける
--     3) 実施・キャンセル・変更を管理画面から手で記録できるようにする
--
--   🔴 既存の consult_bookings の列・データ・フォームは一切変えません。
--      追加するのは appointment_status と implemented_at の2列だけです。
--      （既存の booked_at ＝完了画面の「予約しました」を押した記録はそのまま。
--        こちらは“クリックの記録”で、カレンダーの実予約とは別物として扱います）
--
--   🔴 何度実行しても増えません（create table if not exists ＋ add column if not exists）。
--      実行順に依存しません。consult_bookings が無い環境でもエラーになりません。
--
--   🔴 RLSを有効にし、ポリシーは作りません。
--      読み書きはサーバー側の service role のみ（anon からは触れません）。
--
--   🔴 実行しなくても、サイトの表示・/consult の送信は動きます。
--      cron は「テーブルが無い」を検知して何もせず200を返します（毎時エラーにしない）。
-- ============================================================


-- ------------------------------------------------------------
-- 1) カレンダーの予約（1予定＝1行）
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.appointment_bookings (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- Googleカレンダーの予定ID。取得のたびにこのIDで上書き（upsert）する
  google_event_id   text        NOT NULL,
  summary           text,
  start_at          timestamptz,
  end_at            timestamptz,
  -- confirmed / cancelled / tentative（Googleの status をそのまま正規化して入れる）
  status            text        NOT NULL DEFAULT 'confirmed',
  -- 参加者のメールアドレス（小文字・空白除去して保存。表示に使うだけ）
  attendee_emails   text[]      NOT NULL DEFAULT '{}',
  -- 説明文のハッシュ（中身は保存しない。変更検知用）
  description_hash  text,
  -- Googleが返した status をそのまま（cancelled など）
  raw_status        text,
  synced_at         timestamptz NOT NULL DEFAULT now(),
  -- 突き合わせた consult_bookings.id（一致・候補のときだけ入る）
  matched_consult_id uuid,
  -- email_exact / email_normalized / time_window / none
  match_method      text,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now()
);

-- 既に表がある場合の不足列を補う（このSQLを先に実行していた場合のため）
ALTER TABLE public.appointment_bookings ADD COLUMN IF NOT EXISTS summary text;
ALTER TABLE public.appointment_bookings ADD COLUMN IF NOT EXISTS start_at timestamptz;
ALTER TABLE public.appointment_bookings ADD COLUMN IF NOT EXISTS end_at timestamptz;
ALTER TABLE public.appointment_bookings ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'confirmed';
ALTER TABLE public.appointment_bookings ADD COLUMN IF NOT EXISTS attendee_emails text[] NOT NULL DEFAULT '{}';
ALTER TABLE public.appointment_bookings ADD COLUMN IF NOT EXISTS description_hash text;
ALTER TABLE public.appointment_bookings ADD COLUMN IF NOT EXISTS raw_status text;
ALTER TABLE public.appointment_bookings ADD COLUMN IF NOT EXISTS synced_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE public.appointment_bookings ADD COLUMN IF NOT EXISTS matched_consult_id uuid;
ALTER TABLE public.appointment_bookings ADD COLUMN IF NOT EXISTS match_method text;
ALTER TABLE public.appointment_bookings ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE public.appointment_bookings ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

-- upsert（onConflict: google_event_id）に必要。制約でも索引でも効きます
CREATE UNIQUE INDEX IF NOT EXISTS appointment_bookings_google_event_id_key
  ON public.appointment_bookings (google_event_id);

-- 一覧・期間検索用
CREATE INDEX IF NOT EXISTS appointment_bookings_start_at_idx
  ON public.appointment_bookings (start_at DESC);

-- メールでの突合（配列の包含検索）
CREATE INDEX IF NOT EXISTS appointment_bookings_attendee_emails_idx
  ON public.appointment_bookings USING GIN (attendee_emails);

CREATE INDEX IF NOT EXISTS appointment_bookings_matched_consult_id_idx
  ON public.appointment_bookings (matched_consult_id);

ALTER TABLE public.appointment_bookings ENABLE ROW LEVEL SECURITY;

COMMENT ON TABLE public.appointment_bookings IS
  'Googleカレンダーの予約（生島個別ミーティング）の写し。cronが読み取り専用で取得。書き込みはservice roleのみ';
COMMENT ON COLUMN public.appointment_bookings.status IS
  'confirmed / cancelled / tentative（Googleのstatusを正規化）';
COMMENT ON COLUMN public.appointment_bookings.match_method IS
  'email_exact=完全一致 / email_normalized=正規化一致（+以降除去など） / time_window=時刻の近さによる候補（自動確定しない） / none=該当なし';
COMMENT ON COLUMN public.appointment_bookings.matched_consult_id IS
  'consult_bookings.id。外部キーは張らない（テーブル未作成の環境でも流せるようにするため）';


-- ------------------------------------------------------------
-- 2) consult_bookings に「予約の状態」を足す（既存列は触らない）
--    🔴 consult_bookings が無い環境では何もしない（エラーにしない）
-- ------------------------------------------------------------
DO $$
BEGIN
  IF to_regclass('public.consult_bookings') IS NOT NULL THEN
    -- 予約済 / 実施 / キャンセル / 変更（手で更新する。null は未設定）
    ALTER TABLE public.consult_bookings ADD COLUMN IF NOT EXISTS appointment_status text;
    -- 実施した日時（appointment_status='実施' にしたときに管理画面が入れる）
    ALTER TABLE public.consult_bookings ADD COLUMN IF NOT EXISTS implemented_at timestamptz;

    COMMENT ON COLUMN public.consult_bookings.appointment_status IS
      '予約の状態（2026-12-04〜・手動更新）: 予約済 / 実施 / キャンセル / 変更。null は未設定';
    COMMENT ON COLUMN public.consult_bookings.implemented_at IS
      '実施した日時（2026-12-04〜・手動更新）';
  END IF;
END $$;


-- ------------------------------------------------------------
-- 確認用（実行後にこの1行で、列が増えたかを見られます）
--   appointment_bookings の11列と、
--   consult_bookings の appointment_status / implemented_at が出ればOKです。
-- ------------------------------------------------------------
select table_name, column_name, data_type
from information_schema.columns
where table_schema = 'public'
  and (
    table_name = 'appointment_bookings'
    or (table_name = 'consult_bookings'
        and column_name in ('appointment_status', 'implemented_at'))
  )
order by table_name, ordinal_position;
