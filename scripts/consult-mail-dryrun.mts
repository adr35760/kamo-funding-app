/**
 * 相談メールの DRY RUN（2026-12-07 t iku 依頼の③の検証用）。
 *
 * 🔴 本番の宛先には**送らない**。文面を組み立てて、宛先・件名・本文の先頭を出すだけ。
 *    実際の送信は管理画面の「この内容で送信」を押したときだけ。
 *
 * 使い方: npx tsx scripts/consult-mail-dryrun.mts
 */

import { buildConsultMail, type ConsultMailTemplateId } from '../src/lib/consult-mail';

const NAME = '山田 太郎';
const EXTRA = '12月10日（木）の回はいかがでしょうか。';
const APPOINTMENT = { startAt: '2026-12-08T06:00:00.000Z', minutes: 45 };

const CASES: { id: ConsultMailTemplateId; withAppointment: boolean }[] = [
  { id: 'schedule', withAppointment: false },
  { id: 'seminar', withAppointment: false },
  { id: 'thanks', withAppointment: false },
  { id: 'materials', withAppointment: false },
  { id: 'reminder_day_before', withAppointment: true },
  { id: 'reminder_same_day', withAppointment: true },
  { id: 'followup_unbooked', withAppointment: false },
];

for (const c of CASES) {
  const content = buildConsultMail(c.id, {
    name: NAME,
    extraNote: c.id === 'thanks' ? EXTRA : null,
    appointment: c.withAppointment ? APPOINTMENT : { startAt: null },
  });
  console.log('='.repeat(72));
  console.log(`template: ${c.id}`);
  console.log(`to: ${'dryrun@example.com'}（※実際には送りません）`);
  console.log(`subject: ${content.subject}`);
  console.log('body(first 12 lines):');
  console.log(content.text.split('\n').slice(0, 12).join('\n'));
  console.log(`chars: text=${content.text.length} html=${content.html.length}`);
  if (content.text.includes('__NAME__') || content.html.includes('__NAME__')) {
    throw new Error(`name placeholder left in ${c.id}`);
  }
}
console.log('='.repeat(72));
console.log('DRY RUN OK: 7 templates built, nothing sent.');
