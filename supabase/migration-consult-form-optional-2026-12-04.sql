-- ============================================================
-- /consult 無料診断フォームの任意項目化（2026-12-04 t iku 指示）
--
--   何をするか:
--     1) consult_bookings.age   の NOT NULL を外す（年齢は任意になった）
--     2) consult_bookings.gender の NOT NULL を外す（性別は任意になった）
--     3) 新項目 category（挑戦したいことのカテゴリー）を追加
--     4) 新項目 other（その他の相談事項）を追加
--
--   🔴 何度実行しても安全です（drop not null は繰り返し可／add column if not exists）。
--   🔴 テーブルがまだ無い環境でもエラーになりません（何もせず終わります）。
--      ※ このSQLの後、/consult の送信内容が consult_bookings に保存されます。
--        実行前でも送信・メール通知・予約カレンダーは動きますが、DBには残りません。
-- ============================================================

DO $$
BEGIN
  IF to_regclass('public.consult_bookings') IS NOT NULL THEN

    -- 1) 年齢を任意に（未入力は null で保存）
    IF EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'consult_bookings' AND column_name = 'age'
    ) THEN
      ALTER TABLE public.consult_bookings ALTER COLUMN age DROP NOT NULL;
    END IF;

    -- 2) 性別を任意に（未入力は null で保存）
    IF EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'consult_bookings' AND column_name = 'gender'
    ) THEN
      ALTER TABLE public.consult_bookings ALTER COLUMN gender DROP NOT NULL;
    END IF;

    -- 3) カテゴリー列を追加（必須項目。既存行は null のまま）
    ALTER TABLE public.consult_bookings ADD COLUMN IF NOT EXISTS category text;

    -- 4) その他の相談事項の列を追加（任意）
    ALTER TABLE public.consult_bookings ADD COLUMN IF NOT EXISTS other text;

    COMMENT ON COLUMN public.consult_bookings.age IS
      '任意（2026-12-04〜）。未入力は null';
    COMMENT ON COLUMN public.consult_bookings.gender IS
      '任意（2026-12-04〜）。未入力は null';
    COMMENT ON COLUMN public.consult_bookings.category IS
      '挑戦したいことのカテゴリー（2026-12-04〜・必須8択）';
    COMMENT ON COLUMN public.consult_bookings.other IS
      'その他の相談事項（2026-12-04〜・任意）';

  END IF;
END $$;


-- ------------------------------------------------------------
-- 確認用（実行後にこの1行で、列と「空欄OK」になったかを見られます）
--   age / gender が is_nullable = YES、category / other が増えていればOKです。
-- ------------------------------------------------------------
select column_name, is_nullable, data_type
from information_schema.columns
where table_schema = 'public'
  and table_name = 'consult_bookings'
  and column_name in ('age', 'gender', 'category', 'other')
order by column_name;
