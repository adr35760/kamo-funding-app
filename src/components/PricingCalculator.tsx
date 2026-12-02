'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  CONSULT_PLANS,
  DETAIL_SHEET_FEE,
  OFFICE_PLANS,
  PLATFORM_FEE_RATE,
  PLATFORM_FEE_RATE_WITH_TAX,
  SIMULATION_NOTE,
  SPOT_PLAN_PRICE,
  yen,
} from '@/lib/pricing-plans';

const ENTERPRISE = 'enterprise';
const FULL = '385000';

/**
 * 費用シミュレーション（/menu の中盤）。
 * 2026-12-02 t iku 原稿（kamo-pricing-v2.html）の計算式をそのまま移植した。
 * 🔴 料金は pricing-plans.ts から引く（ここに金額を直書きしない）。
 */
export default function PricingCalculator() {
  const [amount, setAmount] = useState(3_000_000);
  const [plan, setPlan] = useState<string>(FULL);
  const [credit, setCredit] = useState(false);
  const [officePrice, setOfficePrice] = useState(0);
  const [rate, setRate] = useState(PLATFORM_FEE_RATE);

  // プラン／事務局カードの「このプランで試算」「相談する」から選択状態を合わせる
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      const el = e.target as HTMLElement | null;
      const planEl = el?.closest('[data-plan-price]') as HTMLElement | null;
      if (planEl?.dataset.planPrice) setPlan(planEl.dataset.planPrice);
      const office = el?.closest('[data-office-price]') as HTMLElement | null;
      if (office?.dataset.officePrice) setOfficePrice(Number(office.dataset.officePrice));
    };
    document.addEventListener('click', handler);
    return () => document.removeEventListener('click', handler);
  }, []);

  const isEnterprise = plan === ENTERPRISE;
  const planPrice = isEnterprise ? 0 : Number(plan);
  // スポット支払済みの控除はフルサポート以上（フル/エンタープライズ）への変更時だけ
  const deduction = plan === FULL && credit ? SPOT_PLAN_PRICE : 0;

  const { fee, total, net, rest } = useMemo(() => {
    const a = Math.max(0, amount || 0);
    const f = a * rate;
    const t = f + planPrice + officePrice + DETAIL_SHEET_FEE - deduction;
    return { fee: f, total: t, net: a - t, rest: Math.max(0, a - t) };
  }, [amount, planPrice, officePrice, rate, deduction]);

  // 積み上げバーの比率（合計が目標額を超える場合も崩れないよう、最大値で正規化）
  const denom = Math.max(amount, total, 1);
  const pct = (v: number) => `${(Math.max(0, v) / denom) * 100}%`;

  const deductionLabel = isEnterprise
    ? credit
      ? '33,000円控除（見積時）'
      : '—'
    : deduction
      ? `−${yen(deduction)}`
      : '0円';

  return (
    <div className="calc">
      <div>
        <label className="field">
          目標支援額（円）
          <input
            type="number"
            min={0}
            step={10000}
            value={amount}
            onChange={(e) => setAmount(Number(e.target.value))}
          />
        </label>

        <label className="field">
          コンサルティング
          <select value={plan} onChange={(e) => setPlan(e.target.value)}>
            {CONSULT_PLANS.filter((p) => p.price !== null && !p.enterprise).map((p) => (
              <option value={String(p.price)} key={p.name}>
                {p.name}
              </option>
            ))}
            <option value={ENTERPRISE}>エンタープライズ（個別見積）</option>
          </select>
        </label>

        <label className="creditField">
          <input
            type="checkbox"
            checked={credit}
            disabled={plan === '220000'}
            onChange={(e) => setCredit(e.target.checked)}
          />
          スポットコンサル{yen(SPOT_PLAN_PRICE)}を支払済み（フルサポート以上への変更）
        </label>

        <label className="field">
          事務局サポート
          <select value={officePrice} onChange={(e) => setOfficePrice(Number(e.target.value))}>
            <option value={0}>利用しない</option>
            {OFFICE_PLANS.map((p) => (
              <option value={p.price} key={p.name}>
                {p.name.replace('事務局', '')}
              </option>
            ))}
          </select>
        </label>

        <label className="field">
          掲載・決済費用の税の扱い（試算条件）
          <select value={rate} onChange={(e) => setRate(Number(e.target.value))}>
            <option value={PLATFORM_FEE_RATE}>20％で試算</option>
            <option value={PLATFORM_FEE_RATE_WITH_TAX}>20％に消費税10％を加算して試算</option>
          </select>
        </label>
      </div>

      <div className="result" aria-live="polite">
        <div>
          掲載・決済費用
          <output>{isEnterprise ? '個別見積' : yen(fee)}</output>
        </div>
        <div>
          コンサルティング
          <output>{isEnterprise ? '個別見積' : yen(planPrice)}</output>
        </div>
        <div>
          スポット支払済み控除
          <output>{deductionLabel}</output>
        </div>
        <div>
          事務局<output>{yen(officePrice)}</output>
        </div>
        <div>
          明細作成費<output>{yen(DETAIL_SHEET_FEE)}</output>
        </div>
        <div>
          今後の費用合計
          <output>{isEnterprise ? '個別見積' : yen(total)}</output>
        </div>
        <p>
          今後の費用差引後の概算残額
          <output className="big">{isEnterprise ? '個別見積' : yen(net)}</output>
        </p>
        <div className="bar" aria-hidden="true">
          <i style={{ width: isEnterprise ? '0%' : pct(fee) }} />
          <b style={{ width: isEnterprise ? '0%' : pct(planPrice + officePrice + DETAIL_SHEET_FEE - deduction) }} />
          <em style={{ width: isEnterprise ? '0%' : pct(rest) }} />
        </div>
        <small>{SIMULATION_NOTE}</small>
      </div>
    </div>
  );
}
