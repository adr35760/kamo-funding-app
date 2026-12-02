'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  CONSULT_PLANS,
  DETAIL_SHEET_FEE,
  OFFICE_PLANS,
  PLATFORM_FEE_RATE,
  SIMULATION_NOTE,
  SIMULATION_OPTIONS,
  SPOT_PLAN_PRICE,
  yen,
} from '@/lib/pricing-plans';

const ENTERPRISE = 'enterprise';
const FULL = '385000';

/**
 * 費用シミュレーション（/menu の中盤）。
 *
 * 2026-12-02 t iku 指示:
 *  - 掲載・決済費用は**一律20%**で計算（税の扱いの選択枠を廃止）
 *  - 代わりに「オプション追加1〜3」を選べるようにする
 * 🔴 料金は pricing-plans.ts から引く（ここに金額を直書きしない）。
 */
export default function PricingCalculator() {
  const [amount, setAmount] = useState(3_000_000);
  const [plan, setPlan] = useState<string>(FULL);
  const [credit, setCredit] = useState(false);
  const [officePrice, setOfficePrice] = useState(0);
  const [options, setOptions] = useState<number[]>([0, 0, 0]);

  // プラン／事務局カードの「このプランで試算」から選択状態を合わせる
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
  const optionsTotal = options.reduce((a, b) => a + b, 0);

  const { fee, total, net, rest } = useMemo(() => {
    const a = Math.max(0, amount || 0);
    const f = a * PLATFORM_FEE_RATE;
    const t = f + planPrice + officePrice + optionsTotal + DETAIL_SHEET_FEE - deduction;
    return { fee: f, total: t, net: a - t, rest: Math.max(0, a - t) };
  }, [amount, planPrice, officePrice, optionsTotal, deduction]);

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

        {[0, 1, 2].map((i) => (
          <label className="field" key={i}>
            オプション追加{i + 1}
            <select
              value={options[i]}
              onChange={(e) => {
                const next = [...options];
                next[i] = Number(e.target.value);
                setOptions(next);
              }}
            >
              <option value={0}>なし</option>
              {SIMULATION_OPTIONS.map((o) => (
                <option value={o.price} key={o.label}>
                  {o.label}（{yen(o.price)}）
                </option>
              ))}
            </select>
          </label>
        ))}
      </div>

      <div className="result" aria-live="polite">
        <div>
          掲載・決済費用（20％）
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
          オプション<output>{yen(optionsTotal)}</output>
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
          <b
            style={{
              width: isEnterprise
                ? '0%'
                : pct(planPrice + officePrice + optionsTotal + DETAIL_SHEET_FEE - deduction),
            }}
          />
          <em style={{ width: isEnterprise ? '0%' : pct(rest) }} />
        </div>
        <small>{SIMULATION_NOTE}</small>
      </div>
    </div>
  );
}
