-- ============================================================
-- パスワードなしの閲覧ページ用テーブル（2026-12-04 t iku 指示）
--
--   作るもの:
--     1) public.consult_bookings  … 相談（/consult）の申し込み
--        ※ 2026-11-24 / 12-01 のSQLと同じ内容＋booked_at。未実行ならここで作られます。
--     2) public.contact_inquiries … 問い合わせ（/contact）の受付内容（今回から保存）
--
--   🔴 何度実行しても増えません（create table if not exists ＋ add column if not exists）。
--   🔴 2本のSQL（11-24 / 12-01）を先に実行していても、していなくても動きます。
--      実行順に依存しません。
--   🔴 実行しなくても、/consult と /contact の送信・メール通知は動きます。
--      このSQLは「閲覧ページで見る」ためのものです。
--   🔴 RLSを有効にし、ポリシーは作りません。
--      読み書きはサーバー側の service role のみ（anon からは触れません）。
-- ============================================================


-- ------------------------------------------------------------
-- 1) 相談（/consult）の申し込み
-- ------------------------------------------------------------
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
  booked_at   timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now()
);

-- 既に表がある場合の不足列を補う（NOT NULL を付けないのは、既存行があっても
-- 失敗しないようにするため。新規作成時は上の定義で NOT NULL になる）
ALTER TABLE public.consult_bookings ADD COLUMN IF NOT EXISTS name text;
ALTER TABLE public.consult_bookings ADD COLUMN IF NOT EXISTS gender text;
ALTER TABLE public.consult_bookings ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'これから挑戦したい';
ALTER TABLE public.consult_bookings ADD COLUMN IF NOT EXISTS age integer;
ALTER TABLE public.consult_bookings ADD COLUMN IF NOT EXISTS email text;
ALTER TABLE public.consult_bookings ADD COLUMN IF NOT EXISTS idea text;
ALTER TABLE public.consult_bookings ADD COLUMN IF NOT EXISTS amount text;
ALTER TABLE public.consult_bookings ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'consult';
ALTER TABLE public.consult_bookings ADD COLUMN IF NOT EXISTS user_agent text;
ALTER TABLE public.consult_bookings ADD COLUMN IF NOT EXISTS ip text;
ALTER TABLE public.consult_bookings ADD COLUMN IF NOT EXISTS booked_at timestamptz;
ALTER TABLE public.consult_bookings ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now();

ALTER TABLE public.consult_bookings ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS consult_bookings_created_at_idx
  ON public.consult_bookings (created_at DESC);

COMMENT ON TABLE public.consult_bookings IS
  '予約前アンケート（/consult）。書き込みは service role のみ';
COMMENT ON COLUMN public.consult_bookings.booked_at IS
  '完了画面で「予約しました」が押された時刻（nullは未予約）';


-- ------------------------------------------------------------
-- 2) 問い合わせ（/contact）の受付内容
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.contact_inquiries (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind         text        NOT NULL,
  name         text        NOT NULL,
  organization text,
  email        text        NOT NULL,
  phone        text,
  message      text        NOT NULL,
  mentors      text,
  user_agent   text,
  ip           text,
  created_at   timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.contact_inquiries ADD COLUMN IF NOT EXISTS kind text;
ALTER TABLE public.contact_inquiries ADD COLUMN IF NOT EXISTS name text;
ALTER TABLE public.contact_inquiries ADD COLUMN IF NOT EXISTS organization text;
ALTER TABLE public.contact_inquiries ADD COLUMN IF NOT EXISTS email text;
ALTER TABLE public.contact_inquiries ADD COLUMN IF NOT EXISTS phone text;
ALTER TABLE public.contact_inquiries ADD COLUMN IF NOT EXISTS message text;
ALTER TABLE public.contact_inquiries ADD COLUMN IF NOT EXISTS mentors text;
ALTER TABLE public.contact_inquiries ADD COLUMN IF NOT EXISTS user_agent text;
ALTER TABLE public.contact_inquiries ADD COLUMN IF NOT EXISTS ip text;
ALTER TABLE public.contact_inquiries ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now();

ALTER TABLE public.contact_inquiries ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS contact_inquiries_created_at_idx
  ON public.contact_inquiries (created_at DESC);

COMMENT ON TABLE public.contact_inquiries IS
  '問い合わせ（/contact）。書き込みは service role のみ';
COMMENT ON COLUMN public.contact_inquiries.mentors IS
  'メンター紹介依頼のとき、選択されたメンター名を「、」区切りで1行にしたもの';


-- ------------------------------------------------------------
-- 確認用（実行後にこの2行で、表ができたか・何件あるかを見られます）
-- ------------------------------------------------------------
select count(*) as consult_bookings_rows from public.consult_bookings;
select count(*) as contact_inquiries_rows from public.contact_inquiries;
