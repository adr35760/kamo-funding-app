'use client';

import { useState } from 'react';
import {
  ADVISOR_BANK,
  ADVISOR_COURSE,
  ADVISOR_FORM,
  ADVISOR_FEE_TAX_LABEL,
  ADVISOR_PAYMENT_GUIDE,
  ADVISOR_PAYMENT_METHODS,
  ADVISOR_RECEIPT_NOTE,
  ADVISOR_SITUATIONS,
  advisorCtaLabel,
  advisorPaymentMethodLabel,
  advisorPaymentNextStep,
  type AdvisorPaymentMethod,
} from '@/lib/advisor-training-content';
import type { AdvisorBankAccountRow } from '@/lib/advisor-bank-account';
import { ADVISOR_REASON_MAX, validateAdvisorTraining } from '@/lib/advisor-training-shared';

/**
 * アドバイザー養成講座 第1期の申込フォーム。
 *
 * 🔴 検証は共有モジュール（validateAdvisorTraining）を使う。
 *    サーバー（/api/advisor-training）も同じ関数で検証している。
 * 🔴 送信ボタンの文言は advisorCtaLabel()。決済は確定済み（カード一括＋銀行振込）。
 * 🔴 振込先の口座は**ページに載せない**（いたずら・誤振込の防止）。控えメールにだけ載せる。
 *    ページは「振込先はメールでお送りします」の一文で止める（2026-12-13 指示）。
 */
export default function AdvisorTrainingForm() {
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [submittedName, setSubmittedName] = useState('');
  const [submittedMethod, setSubmittedMethod] = useState<AdvisorPaymentMethod | null>(null);
  const [bankRows, setBankRows] = useState<AdvisorBankAccountRow[] | null>(null);
  const [confirmationSent, setConfirmationSent] = useState(true);
  const [reasonLength, setReasonLength] = useState(0);
  const [paymentMethod, setPaymentMethod] = useState<AdvisorPaymentMethod | ''>('');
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
      paymentMethod: get('paymentMethod'),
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
        bankAccount?: AdvisorBankAccountRow[] | null;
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
      setSubmittedName(checked.value.name);
      setSubmittedMethod(checked.value.paymentMethod);
      setBankRows(
        checked.value.paymentMethod === 'bank' && data.bankAccount && data.bankAccount.length > 0
          ? data.bankAccount
          : null
      );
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
          {submittedMethod && (
            <p className="adv-success-method">
              お支払い方法：<strong>{advisorPaymentMethodLabel(submittedMethod)}</strong>
            </p>
          )}
          {submittedMethod === 'bank' && bankRows ? (
            <>
              <p>下記の口座へ、お申し込みから{ADVISOR_BANK.deadlineDays}日以内にお振込みください。</p>
              <div className="adv-success-bank">
                <table>
                  <tbody>
                    {bankRows.map(row => (
                      <tr key={row.label}>
                        <th>{row.label}</th>
                        <td>{row.value}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p className="adv-success-bank-note">{ADVISOR_BANK.payeeNote}</p>
              </div>
              <p>{ADVISOR_BANK.confirmNote}</p>
              <p className="adv-success-unsettled">{ADVISOR_BANK.unsettledNote}</p>
            </>
          ) : (
            submittedMethod && <p>{advisorPaymentNextStep(submittedMethod)}</p>
          )}
          <p className="adv-success-receipt">{ADVISOR_RECEIPT_NOTE}</p>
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
          <p className="adv-hint">ご案内とお支払いのご連絡は、このアドレスにお送りします。</p>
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

        {/* お支払い方法（2026-12-13 確定：カード一括＋銀行振込。分割は1月に追加予定） */}
        <fieldset className="adv-field adv-payment-field">
          <legend className="adv-payment-legend">
            {ADVISOR_PAYMENT_GUIDE.heading}
            <span className="adv-req">必須</span>
          </legend>
          <p className="adv-payment-amount">
            {ADVISOR_PAYMENT_GUIDE.amountPrefix} <strong>{ADVISOR_FEE_TAX_LABEL}</strong>
          </p>

          <div className="adv-payment-options">
            {ADVISOR_PAYMENT_METHODS.map(method => (
              <label
                key={method.value}
                className={`adv-payment-option${
                  paymentMethod === method.value ? ' adv-payment-option--selected' : ''
                }`}
              >
                <input
                  type="radio"
                  name="paymentMethod"
                  value={method.value}
                  checked={paymentMethod === method.value}
                  onChange={() => setPaymentMethod(method.value)}
                  required
                />
                <span className="adv-payment-option-body">
                  <span className="adv-payment-option-label">{method.label}</span>
                  <span className="adv-payment-option-hint">{method.hint}</span>
                </span>
              </label>
            ))}
          </div>

          {paymentMethod === 'bank' && (
            <div className="adv-bank-panel">
              <p className="adv-bank-lead">{ADVISOR_BANK.pendingAccountNote}</p>
              <ul className="adv-bank-notes">
                <li>
                  お振込みは<strong>お申し込みから{ADVISOR_BANK.deadlineDays}日以内</strong>にお願いします。
                </li>
                <li>{ADVISOR_BANK.confirmNote}</li>
              </ul>
            </div>
          )}

          <p className="adv-payment-receipt">{ADVISOR_RECEIPT_NOTE}</p>
        </fieldset>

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

        <p className="adv-form-note">
          {ADVISOR_FORM.submitNote}
          {ADVISOR_PAYMENT_GUIDE.note}
        </p>
      </form>
    </div>
  );
}
