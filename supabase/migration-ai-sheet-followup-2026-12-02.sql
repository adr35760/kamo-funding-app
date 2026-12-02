-- ============================================================
-- AIシート提出後のフォロー（リマインド）メール — 送信状態の記録
--
-- 実行方法:
--   1) Supabase ダッシュボード → 左メニュー「SQL Editor」
--   2) 「New query」に本ファイルの内容を貼り付け
--   3) 右下の「Run」を押す（数秒で完了します）
--
-- 何度実行しても安全です（IF NOT EXISTS）。
-- このSQLを実行するまで、フォロー用cronは「未実行」を返して
-- 1通も送りません（列が無いので対象を判定できないため）。
-- ============================================================

ALTER TABLE public.ai_generations
  ADD COLUMN IF NOT EXISTS followup_sent_at TIMESTAMPTZ;

ALTER TABLE public.ai_generations
  ADD COLUMN IF NOT EXISTS followup_error TEXT;

-- 未送信の抽出を軽くする（送信済みは index に載せない）
CREATE INDEX IF NOT EXISTS ai_generations_followup_pending_idx
  ON public.ai_generations (created_at)
  WHERE followup_sent_at IS NULL;

COMMENT ON COLUMN public.ai_generations.followup_sent_at IS
  'AIシート提出後のフォロー（リマインド）メールを送信した日時。NULL=未送信（2026-12-02 t iku依頼）';
COMMENT ON COLUMN public.ai_generations.followup_error IS
  'フォロー（リマインド）メールの直近の送信失敗理由。成功時はNULLに戻す';
