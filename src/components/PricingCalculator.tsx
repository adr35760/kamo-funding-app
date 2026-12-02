'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  CONSULT_PLANS,
  DETAIL_SHEET_FEE,
  OFFICE_PLANS,
  PLATFORM_FEE_RATE,
  PLATFORM_FEE_RATE_WITH_TAX,
  yen,
} from '@/lib/pricing-plans';

/**
 * 費用シミュレーション（/menu の中盤）。
 * 2026-12-02 t iku 原稿（kamo-pricing.html）の計算式をそのまま移植した。
 * 🔴 料金は pricing-plans.ts から引く（ここに金額を直書きしない）。
 */
export default function PricingCalculator() {
  const [amount, setAmount] = useState(3_000_000);
  const [planPrice, setPlanPrice] = useState(385_000);
  const [officePrice, setOfficePrice] = useState(0);
  const [rate, setRate] = useState(PLATFORM_FEE_RATE);

  // プラン／事務局カードの「このプランで試算」を押したら、その金額を選択状態にする
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      const el = e.target as HTMLElement | null;
      const plan = el?.closest('[data-plan-price]') as HTMLElement | null;
      if (plan?.dataset.planPrice) setPlanPrice(Number(plan.dataset.planPrice));
      const office = el?.closest('[data-office-price]') as HTMLElement | null;
      if (office?.dataset.officePrice) setOfficePrice(Number(office.dataset.officePrice));
    };
    document.addEventListener('click', handler);
    return () => document.removeEventListener('click', handler);
  }, []);

  const { fee, total, net, rest } = useMemo(() => {
    const a = Math.max(0, amount || 0);
    const f = a * rate;
    const t = f + planPrice + officePrice + DETAIL_SHEET_FEE;
    return { fee: f, total: t, net: a - t, rest: Math.max(0, a - t) };
  }, [amount, planPrice, officePrice, rate]);

  // 積み上げバーの比率（合計が目標額を超える場合も崩れないよう、最大値で正規化）
  const denom = Math.max(amount, total, 1);
  const pct = (v: number) => `${(Math.max(0, v) / denom) * 100}%`;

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
          <select value={planPrice} onChange={(e) => setPlanPrice(Number(e.target.value))}>
            {CONSULT_PLANS.filter((p) => p.price >= 200000).map((p) => (
              <option value={p.price} key={p.name}>
                {p.name}
              </option>
            ))}
          </select>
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
          掲載・決済費用<output>{yen(fee)}</output>
        </div>
        <div>
          コンサルティング<output>{yen(planPrice)}</output>
        </div>
        <div>
          事務局<output>{yen(officePrice)}</output>
        </div>
        <div>
          明細作成費<output>{yen(DETAIL_SHEET_FEE)}</output>
        </div>
        <div>
          費用合計<output>{yen(total)}</output>
        </div>
        <p>
          費用差引後の概算残額<output className="big">{yen(net)}</output>
        </p>
        <div className="bar" aria-hidden="true">
          <i style={{ width: pct(fee) }} />
          <b style={{ width: pct(planPrice + officePrice + DETAIL_SHEET_FEE) }} />
          <em style={{ width: pct(rest) }} />
        </div>
        <small>原価・送料・広告・カード決済等の追加費用は含みません。実際の請求額とは異なる場合があります。</small>
      </div>
    </div>
  );
}
