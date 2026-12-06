-- ============================================================
-- 個別相談の「成約」を記録する欄を追加（2026-12-06 t iku 依頼）
--
--   目的:
--     /admin の「相談（/consult）」タブで、相談のあとどうなったか
--     （成約・失注・保留）と、成約したときの種別・金額・成約日を記録できるようにする。
--     記録があれば「ダッシュボード」タブの成約（スポット／フル／ENT）と
--     成約率・成約金額が実数で出る。
--
--   🔴 追加するのは5列だけ。すべて NULL 可で、既存の行・データ・フォームは変わりません。
--      （既存の appointment_status / implemented_at もそのまま）
--
--   🔴 何度実行しても増えません（add column if not exists / create index if not exists）。
--      consult_bookings が無い環境でもエラーにならず、何もせず終わります。
--
--   🔴 RLS は既存のまま（新しいポリシーは作りません）。
--      読み書きはサーバー側の service role のみです。
--
--   🔴 実行しなくても、サイトの表示・/consult の送信・管理画面の一覧は動きます。
--      ただし成約の記録欄は「まだDBにありません」と表示され、入力できません。
--
--   列の意味:
--     contract_status … 結果。'成約' / '失注' / '保留'。NULL は未入力。
--     contract_type   … 成約の種別。'スポット' / 'フル' / 'ENT'。'成約' のときだけ入れる想定。
--     contract_amount … 成約金額（円・税込）。0〜100,000,000 を想定。
--     contracted_at   … 成約日（失注のときは失注日として使う）。YYYY-MM-DD。
--     contract_note   … 任意メモ（失注理由など）。2000文字まで。
--   値のチェックは管理画面の更新API（サーバー側）で行います。
-- ============================================================


-- ------------------------------------------------------------
-- 1) consult_bookings に成約の記録列を足す
-- ------------------------------------------------------------
ALTER TABLE public.consult_bookings
  ADD COLUMN IF NOT EXISTS contract_status text;

ALTER TABLE public.consult_bookings
  ADD COLUMN IF NOT EXISTS contract_type text;

ALTER TABLE public.consult_bookings
  ADD COLUMN IF NOT EXISTS contract_amount bigint;

ALTER TABLE public.consult_bookings
  ADD COLUMN IF NOT EXISTS contracted_at date;

ALTER TABLE public.consult_bookings
  ADD COLUMN IF NOT EXISTS contract_note text;


-- ------------------------------------------------------------
-- 2) 列の意味をDBにも書いておく（管理画面の外から見ても分かるように）
-- ------------------------------------------------------------
COMMENT ON COLUMN public.consult_bookings.contract_status IS
  '相談後の結果: 成約 / 失注 / 保留。NULL は未入力（2026-12-06 追加）';
COMMENT ON COLUMN public.consult_bookings.contract_type IS
  '成約の種別: スポット / フル / ENT。成約のときだけ入れる想定';
COMMENT ON COLUMN public.consult_bookings.contract_amount IS
  '成約金額（円・税込）。0〜100,000,000 を想定。NULL は未入力';
COMMENT ON COLUMN public.consult_bookings.contracted_at IS
  '成約日（失注のときは失注日として使う）。月次の成約件数・金額はこの日付で数える';
COMMENT ON COLUMN public.consult_bookings.contract_note IS
  '成約・失注のメモ（失注理由など）。2000文字まで';


-- ------------------------------------------------------------
-- 3) 集計で使う索引（ダッシュボードの絞り込み用）
-- ------------------------------------------------------------
CREATE INDEX IF NOT EXISTS consult_bookings_contract_status_idx
  ON public.consult_bookings (contract_status);

CREATE INDEX IF NOT EXISTS consult_bookings_contracted_at_idx
  ON public.consult_bookings (contracted_at);


-- 確認（任意）: 5列そろったかを見る
--   select column_name, data_type
--     from information_schema.columns
--    where table_name = 'consult_bookings'
--      and column_name like 'contract%'
--    order by column_name;
