-- ============================================================
-- お問い合わせフォームに「アドバイザーに応募」「メンターに立候補」のチェックを追加（2026-12-07 t iku指示）
--
--   保存先 contact_inquiries に2列を足すだけ。既存の行・画面・メールは変わりません。
--   何度実行しても増えません（add column if not exists）。
--
--   🔴 実行しなくても、フォームの送信・メール通知は動きます（チェックはメール本文に載ります）。
--      管理画面や閲覧ページに残したい場合に、このSQLを実行してください。
-- ============================================================

alter table public.contact_inquiries add column if not exists wants_advisor boolean;
alter table public.contact_inquiries add column if not exists wants_mentor boolean;

comment on column public.contact_inquiries.wants_advisor is 'アドバイザーに応募する（チェック時 true）';
comment on column public.contact_inquiries.wants_mentor is 'メンターに立候補する（チェック時 true）';

-- 確認（任意）
-- select column_name, data_type from information_schema.columns
--  where table_name='contact_inquiries' and column_name like 'wants%';
