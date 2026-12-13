'use client';

import { useState } from 'react';
import {
  ADVISOR_COURSE,
  ADVISOR_FORM,
  ADVISOR_PAYMENT_PENDING_NOTE,
  ADVISOR_PAYMENT_STATUS,
  ADVISOR_SITUATIONS,
  advisorCtaLabel,
  advisorPaymentNextStep,
} from '@/lib/advisor-training-content';
import { ADVISOR_REASON_MAX, validateAdvisorTraining } from '@/lib/advisor-training-shared';

/**
 * アドバイザー養成講座 第1期の申込フォーム。
 *
 * 🔴 検証は共有モジュール（validateAdvisorTraining）を使う。
 *    サーバー（/api/advisor-training）も同じ関数で検証している。
 * 🔴 送信ボタンの文言は advisorCtaLabel()。決済が未確定のあいだは
 *    「申込む（決済のご案内を追って送ります）」で、確定後に1行直せば差し替わる。
 */
export default function AdvisorTrainingForm() {
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [submittedName, setSubmittedName] = useState('');
  const [confirmationSent, setConfirmationSent] = useState(true);
  const [reasonLength, setReasonLength] = useState(0);
  const [errors, setErrors] = useState<string[]>([]);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (submitting) return;

    const fd = new FormData(e.currentTarget);
    const get = (k: string) => String(fd.get(k) ?? '').trim();
    const payload = {
      name: get('name'),
      email: get('email'),
      phone: get('phone'),
      company: get('company'),
      situation: get('situation'),
      reason: get('reason'),
      agree: fd.get('agree') === 'on',
    };

    const checked = validateAdvisorTraining(payload);
    if (!checked.ok) {
      setErrors(checked.errors);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    setSubmitting(true);
    setErrors([]);
    try {
      const res = await fetch('/api/advisor-training', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        errors?: string[];
        confirmationSent?: boolean;
      };
      if (!res.ok || !data.ok) {
        setErrors(
          data.errors && data.errors.length > 0
            ? data.errors
            : ['送信に失敗しました。時間をおいてもう一度お試しください']
        );
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }
      setConfirmationSent(data.confirmationSent !== false);
      setSubmittedName(payload.name);
      setSubmitted(true);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch {
      setErrors(['通信エラーで送信できませんでした。電波の良い場所でもう一度お試しください']);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } finally {
      setSubmitting(false);
    }
  };

  if (submitted) {
    return (
      <div className="adv-form-card">
        <div className="adv-success">
          <div className="adv-success-mark" aria-hidden="true">✓</div>
          <h3>お申し込みを受け付けました</h3>
          <p>
            {submittedName ? `${submittedName} 様、` : ''}
            「{ADVISOR_COURSE.name} {ADVISOR_COURSE.term}」のお申し込みを受け付けました。
          </p>
          <p>{advisorPaymentNextStep()}</p>
          {!confirmationSent && (
            <p className="adv-success-caution">
              控えメールをお送りできなかったため、受付の控えは残っていません。
              お手数ですが info@local-creation.com へご連絡ください。
            </p>
          )}
          <p className="adv-success-back">
            <a href="/">トップページへ戻る</a>
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="adv-form-card">
      <h2>
        {ADVISOR_FORM.heading}
        <span className="adv-form-term">{ADVISOR_COURSE.term}</span>
      </h2>
      <p className="adv-form-lead">{ADVISOR_FORM.lead}</p>

      {errors.length > 0 && (
        <div className="adv-error" role="alert">
          {errors.map((msg, i) => (
            <p key={i}>{msg}</p>
          ))}
        </div>
      )}

      <form onSubmit={handleSubmit} noValidate>
        <div className="adv-field">
          <label htmlFor="adv-name">
            氏名<span className="adv-req">必須</span>
          </label>
          <input id="adv-name" name="name" type="text" autoComplete="name" placeholder="山田 太郎" required />
        </div>

        <div className="adv-field">
          <label htmlFor="adv-email">
            メールアドレス<span className="adv-req">必須</span>
          </label>
          <input
            id="adv-email"
            name="email"
            type="email"
            autoComplete="email"
            inputMode="email"
            placeholder="example@example.com"
            required
          />
          <p className="adv-hint">ご案内と決済のご連絡は、このアドレスにお送りします。</p>
        </div>

        <div className="adv-field">
          <label htmlFor="adv-phone">
            電話番号<span className="adv-req">必須</span>
          </label>
          <input
            id="adv-phone"
            name="phone"
            type="tel"
            autoComplete="tel"
            inputMode="tel"
            placeholder="090-1234-5678"
            required
          />
        </div>

        <div className="adv-field">
          <label htmlFor="adv-company">
            会社名または屋号<span className="adv-req">必須</span>
          </label>
          <input
            id="adv-company"
            name="company"
            type="text"
            autoComplete="organization"
            placeholder="株式会社KAMO／屋号なしの場合は「個人」"
            required
          />
        </div>

        <div className="adv-field">
          <label htmlFor="adv-situation">
            現在の状況<span className="adv-req">必須</span>
          </label>
          <select id="adv-situation" name="situation" defaultValue="" required>
            <option value="" disabled>
              選択してください
            </option>
            {ADVISOR_SITUATIONS.map(s => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>

        <div className="adv-field">
          <label htmlFor="adv-reason">
            関わりたい理由<span className="adv-any">任意</span>
          </label>
          <textarea
            id="adv-reason"
            name="reason"
            rows={5}
            maxLength={ADVISOR_REASON_MAX}
            placeholder="いま関心のある分野や、講座で学びたいことなど（未記入でもお申し込みいただけます）"
            onChange={e => setReasonLength(e.currentTarget.value.length)}
          />
          <p className="adv-hint">
            {reasonLength} / {ADVISOR_REASON_MAX}文字
          </p>
        </div>

        <label className="adv-agree">
          <input type="checkbox" name="agree" required />
          <span>
            <a href="/privacy" target="_blank" rel="noopener noreferrer">
              プライバシーポリシー
            </a>
            に同意します
            <span className="adv-req">必須</span>
          </span>
        </label>

        <button type="submit" className="adv-submit" disabled={submitting}>
          {submitting ? '送信中…' : advisorCtaLabel()}
        </button>

        {ADVISOR_PAYMENT_STATUS === 'pending' && (
          <p className="adv-payment-note">{ADVISOR_PAYMENT_PENDING_NOTE}</p>
        )}
        <p className="adv-form-note">{ADVISOR_FORM.submitNote}</p>
      </form>
    </div>
  );
}
