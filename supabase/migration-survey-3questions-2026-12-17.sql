-- 2026-12-17 t iku依頼: 掲載説明会アンケートに設問7〜9を追加（冪等）
-- 実行: Supabase SQL Editor にこのファイルの中身をそのまま貼って Run
ALTER TABLE survey_responses ADD COLUMN IF NOT EXISTS interested_operations BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE survey_responses ADD COLUMN IF NOT EXISTS wants_kamogashira_meetup BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE survey_responses ADD COLUMN IF NOT EXISTS wants_challenger_meetup BOOLEAN NOT NULL DEFAULT FALSE;
