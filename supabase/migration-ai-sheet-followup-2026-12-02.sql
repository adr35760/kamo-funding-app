-- ============================================================
-- AIシート提出後のフォロー（リマインド）メール — 送信状態の記録
--
-- 実行方法:
--   1) Supabase ダッシュボード → 左メニュー「SQL Editor」
--   2) 「New query」に本ファイルの内容を貼り付け
--   3) 右下の「Run」を押す（数秒で完了します）
--
-- 何度実行しても安全です（IF NOT EXISTS）。
-- 🔴 このSQLを実行するまで、フォロー用cronは「未実行」を返して
--    1通も送りません（列が無いので対象を判定できないため）。
-- 🔴 2026-12-02 t iku指示: 送信前に必ず生島さん（事務局）の確認を取る。
--    そのため「承認待ち（pending）」を持ち、管理画面で承認してから送る。
-- ============================================================

ALTER TABLE public.ai_generations
  ADD COLUMN IF NOT EXISTS followup_status TEXT;

ALTER TABLE public.ai_generations
  ADD COLUMN IF NOT EXISTS followup_pending_at TIMESTAMPTZ;

ALTER TABLE public.ai_generations
  ADD COLUMN IF NOT EXISTS followup_notified_at TIMESTAMPTZ;

ALTER TABLE public.ai_generations
  ADD COLUMN IF NOT EXISTS followup_approved_at TIMESTAMPTZ;

ALTER TABLE public.ai_generations
  ADD COLUMN IF NOT EXISTS followup_approved_by TEXT;

ALTER TABLE public.ai_generations
  ADD COLUMN IF NOT EXISTS followup_sent_at TIMESTAMPTZ;

ALTER TABLE public.ai_generations
  ADD COLUMN IF NOT EXISTS followup_error TEXT;

COMMENT ON COLUMN public.ai_generations.followup_status IS
  '提出後フォローの状態: NULL=未処理 / pending=承認待ち / sent=送信済み / skipped=見送り（2026-12-02）';
COMMENT ON COLUMN public.ai_generations.followup_pending_at IS
  '承認待ちになった日時（cronが提出から1日後にセットする）';
COMMENT ON COLUMN public.ai_generations.followup_notified_at IS
  '事務局（生島さん）へ承認依頼メールを送った日時。NULL=未通知';

COMMENT ON COLUMN public.ai_generations.followup_approved_at IS
  '管理画面で承認した日時';
COMMENT ON COLUMN public.ai_generations.followup_approved_by IS
  '承認した人の名前（管理画面の入力 or ログイン名）';
COMMENT ON COLUMN public.ai_generations.followup_sent_at IS
  'フォロー（リマインド）メールを送信した日時。NULL=未送信';
COMMENT ON COLUMN public.ai_generations.followup_error IS
  'フォロー（リマインド）メールの直近の送信失敗理由。成功時はNULLに戻す';

-- 承認待ちの抽出を軽くする
CREATE INDEX IF NOT EXISTS ai_generations_followup_pending_idx
  ON public.ai_generations (followup_pending_at)
  WHERE followup_status = 'pending';
