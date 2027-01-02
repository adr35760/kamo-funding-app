import type { Metadata } from 'next';
import '@/styles/menu.css';
import SiteHeader from '@/components/SiteHeader';
import LegalFooter from '@/components/LegalFooter';
import PricingCalculator from '@/components/PricingCalculator';
import {
  COMPARISON_HEAD,
  COMPARISON_NOTE,
  COMPARISON_ROWS,
  CONSULT_PLANS,
  ANYTIME_CONSULT,
  OFFICE_PLANS,
  PRICING_FAQ,
  PRICING_OPTIONS,
  PlanFeature,
  PAYMENT_GROUPS,
  BANK_TRANSFER,
  HERO_SUB_NOTES,
  MENTOR_REF_LABEL,
  MENTOR_REF_HREF,
  yen,
} from '@/lib/pricing-plans';

export const metadata: Metadata = {
  title: '料金・サポートプラン｜KAMOファンディング',
  description:
    'KAMOファンディングのコンサルティングプラン（スポット33,000円／セルフ220,000円／フルサポート485,000円／エンタープライズ個別見積）、事務局サポート、その他の制作・運用費用をまとめています。目標支援額から概算費用を試算できます。',
};

/**
 * 機能リストの中の「（＊メンターはページ参照）」だけを、紹介依頼ページへのリンクにする
 * （2026-12-18 t iku指示）。
 * 2027-01-02 t iku指示: 見出し＋小項目（AI設定（Muse））にも対応。
 */
function renderFeature(feature: PlanFeature) {
  if (typeof feature !== 'string') {
    return (
      <>
        {feature.label}
        <ul className="plan-subfeatures">
          {feature.sub.map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ul>
      </>
    );
  }
  const idx = feature.indexOf(MENTOR_REF_LABEL);
  if (idx < 0) return feature;
  return (
    <>
      {feature.slice(0, idx)}
      <a className="feature-mentor-link" href={MENTOR_REF_HREF}>
        {MENTOR_REF_LABEL}
      </a>
    </>
  );
}

/**
 * /menu — 料金・サポートプラン（メニュー）ページ
 *
 * 2026-12-02 t iku が添付した原稿（kamo-pricing-v2.html）を、サイト内のページとして実装。
 * デザイン・文言・金額・計算式は原稿どおり。ヘッダー／フッターだけサイト共通のものに差し替えている。
 *
 * v2の変更点: スポット33,000円＋AIツール提供／エンタープライズ（個別見積）を追加＝4プラン／
 * スポット支払済みの33,000円控除を比較表・シミュレーション・FAQに反映。
 *
 * 🔴 金額・条件は src/lib/pricing-plans.ts の1箇所が正（ページに直書きしない）。
 */
export default function MenuPage() {
  return (
    <div className="pricing-page">
      <SiteHeader current="/menu" />

      <main id="top">
        {/* ===== ヒーロー ===== */}
        <section className="hero-block">
          <div className="wrap">
            <div>
              <div className="eyebrow">PRICING &amp; SUPPORT</div>
              <h1>
                挑戦に合わせて選べる。
                <br />
                <span>料金とサポート。</span>
              </h1>
              <p>
                資金調達だけでなく、認知拡大とファンづくりへ。
                <br />
                あなたの事業、ステージに合ったクラウドファンディングの進め方と活用実施をご提案します。
              </p>
              {/* 2027-01-02 t iku指示: ※2行は「ご提案します」の下に左寄せ */}
              <p className="hero-notes">
                {HERO_SUB_NOTES.map((line, i) => (
                  <span key={line}>
                    {i > 0 ? <br /> : null}
                    {line}
                  </span>
                ))}
              </p>
              <a className="btn" href="#plans">
                料金プランを見る　↓
              </a>
            </div>
            <div className="heroart">
              <small>KAMO FUNDING</small>
              <strong>
                あなたのできることを、
                <br />
                応援される事業へ。
              </strong>
              <div>01　企画・戦略設計</div>
              <div>02　資金調達・認知拡大</div>
              <div>03　次の挑戦につながる関係づくり</div>
            </div>
          </div>
        </section>

        {/* ===== コンサルティングプラン ===== */}
        <section className="section" id="plans">
          <div className="wrap">
            <div className="heading">
              <div className="eyebrow">CONSULTING</div>
              <h2>コンサルティングプラン</h2>
              <p>取り組み方に合わせて、5つのプランからお選びください。</p>
            </div>

            <div className="grid five" id="consultCards">
              {CONSULT_PLANS.map((plan) => {
                const isEnterprise = Boolean(plan.enterprise);
                const isSpot = plan.price !== null && plan.price < 200000;
                return (
                  <article
                    className={`card${plan.featured ? ' featured' : ''}${isEnterprise ? ' enterprise' : ''}`}
                    key={plan.name}
                  >
                    <span className="tag">{plan.tagline}</span>
                    <h3>{plan.name}</h3>
                    <div className="price">
                      {plan.price === null ? (
                        '個別見積'
                      ) : (
                        <>
                          {yen(plan.price)} <small>税込</small>
                        </>
                      )}
                    </div>
                    <div className="sub">{plan.sub}</div>
                    <ul>
                      {plan.features.map((f) => (
                        <li key={typeof f === 'string' ? f : f.label}>{renderFeature(f)}</li>
                      ))}
                    </ul>
                    {plan.creditNote ? <p className="credit">{plan.creditNote}</p> : null}
                    {plan.promoNote ? <p className="promo">{plan.promoNote}</p> : null}
                    {isSpot || isEnterprise ? (
                      <a className="btn" href="/consult">
                        {isEnterprise ? '個別見積を相談する' : '相談する'}
                      </a>
                    ) : (
                      <a className="btn" href="#calc" data-plan-price={plan.price ?? undefined}>
                        このプランで試算
                      </a>
                    )}
                  </article>
                );
              })}
            {/* 2026-12-07 t iku指示: 60分クラファンなんでも相談（5枚目・実施中の方向け／LINEで日程確認） */}
            <article className="card anytime-card">
              <span className="tag">実施中の方向け</span>
              <h3>{ANYTIME_CONSULT.name}</h3>
              <div className="price">
                {yen(ANYTIME_CONSULT.price)} <small>税込</small>
              </div>
              <div className="sub">{ANYTIME_CONSULT.sub}</div>
              <ul>
                {ANYTIME_CONSULT.lines.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
              <p className="credit">{ANYTIME_CONSULT.note}</p>
              <a
                className="btn"
                href={ANYTIME_CONSULT.href}
                target="_blank"
                rel="noopener noreferrer"
              >
                {ANYTIME_CONSULT.cta} →
              </a>
              <p className="anytime-help">{ANYTIME_CONSULT.ctaHelp}</p>
            </article>

            </div>

            <div className="tablewrap">
              <table>
                <thead>
                  <tr>
                    {COMPARISON_HEAD.map((h) => (
                      <th key={h}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {COMPARISON_ROWS.map((row) => (
                    <tr key={row.label}>
                      <td>{row.label}</td>
                      {row.values.map((v, i) => (
                        <td key={`${row.label}-${i}`}>{v}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <p className="note">{COMPARISON_NOTE}</p>

            {/* ===== お申し込み・お支払い（2027-01-02 t iku指示: メニュー表の下に決済リンク） ===== */}
            <div className="payblock" id="pay">
              <h3>お申し込み・お支払い</h3>
              <p className="paylead">お支払い方法をお選びください。</p>

              {PAYMENT_GROUPS.map((group) => (
                <div className="paygroup" id={`pay-${group.id}`} key={group.id}>
                  <h4>
                    {group.title}
                    {group.sub ? <span>{group.sub}</span> : null}
                  </h4>
                  <div className="paylist">
                    {group.items.map((item) => (
                      <div className="payitem" key={item.name}>
                        <div className="paymeta">
                          <strong>{item.name}</strong>
                          <span>{item.priceLabel}</span>
                          {item.note ? <em>{item.note}</em> : null}
                        </div>
                        <a
                          className="btn"
                          href={item.url}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          決済ページへ
                        </a>
                      </div>
                    ))}
                  </div>
                </div>
              ))}

              <div className="paygroup" id="pay-bank">
                <h4>
                  {BANK_TRANSFER.title}
                  <span>{BANK_TRANSFER.sub}</span>
                </h4>
                <div className="bankinfo">
                  <dl>
                    <div>
                      <dt>銀行名</dt>
                      <dd>{BANK_TRANSFER.account.bank}</dd>
                    </div>
                    <div>
                      <dt>支店</dt>
                      <dd>{BANK_TRANSFER.account.branch}</dd>
                    </div>
                    <div>
                      <dt>口座種別</dt>
                      <dd>{BANK_TRANSFER.account.type}</dd>
                    </div>
                    <div>
                      <dt>口座番号</dt>
                      <dd>{BANK_TRANSFER.account.number}</dd>
                    </div>
                    <div>
                      <dt>口座名義</dt>
                      <dd>{BANK_TRANSFER.account.holder}</dd>
                    </div>
                  </dl>
                </div>
                <p className="paytext">
                  {BANK_TRANSFER.note}
                  <a className="pay-inline-link" href="/contact">
                    お問い合わせはこちら
                  </a>
                </p>
              </div>

              <p className="note">
                エンタープライズプランは個別見積のため、決済ページはございません。
                <a className="pay-inline-link" href="/consult">
                  無料個別相談
                </a>
                よりご相談ください。
              </p>
            </div>
          </div>
        </section>

        {/* ===== 事務局サポート ===== */}
        <section className="section alt" id="office">
          <div className="wrap">
            <div className="heading">
              <div className="eyebrow">OPERATION SUPPORT</div>
              <h2>事務局サポート</h2>
              <p>実務の負担を減らし、企画や集客に集中できる体制へ。</p>
            </div>

            <div className="grid">
              {OFFICE_PLANS.map((plan) => (
                <article className="card" key={plan.name}>
                  <span className="tag">{plan.tagline}</span>
                  <h3>{plan.name}</h3>
                  <div className="price">
                    {yen(plan.price)} <small>税込</small>
                  </div>
                  <div className="sub">&nbsp;</div>
                  <ul>
                    {plan.features.map((f) => (
                      <li key={f}>{f}</li>
                    ))}
                  </ul>
                  <a className="btn" href="#calc" data-office-price={plan.price}>
                    このプランで試算
                  </a>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* ===== 費用シミュレーション ===== */}
        <section className="section" id="calc">
          <div className="wrap">
            <div className="heading">
              <div className="eyebrow">SIMULATION</div>
              <h2>費用シミュレーション</h2>
              <p>
                目標金額とプランを選び、概算費用を確認できます。
                <br />
                コンサルを入れることで成功確率は格段に上がります。払ってでもプラスになれば検討価値ありです（達成率93％）
              </p>
            </div>
            <PricingCalculator />
          </div>
        </section>

        {/* ===== その他の制作・運用費用 ===== */}
        <section className="section alt">
          <div className="wrap">
            <div className="heading">
              <div className="eyebrow">OPTION</div>
              <h2>その他の制作・運用費用</h2>
            </div>
            <div className="tablewrap">
              <table>
                <thead>
                  <tr>
                    <th>サービス</th>
                    <th>税込料金（目安）</th>
                  </tr>
                </thead>
                <tbody>
                  {PRICING_OPTIONS.map((o) => (
                    <tr key={o.label}>
                      <td>{o.label}</td>
                      <td>{o.value}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="note">
              フルサポートのカード決済は別途16,016円、リクルート決済（VISAのみ）は3,850円。交流会・イベント参加費は別途。端数は概算です。
            </p>
          </div>
        </section>

        {/* ===== FAQ ===== */}
        <section className="section faq" id="faq">
          <div className="wrap">
            <div className="heading">
              <div className="eyebrow">FAQ &amp; TERMS</div>
              <h2>ご利用前の確認事項</h2>
            </div>
            {PRICING_FAQ.map((item) => (
              <details key={item.q}>
                <summary>{item.q}</summary>
                <p>{item.a}</p>
              </details>
            ))}
          </div>
        </section>

        {/* ===== 相談CTA ===== */}
        <section className="section cta" id="contact">
          <div className="wrap">
            <h2>あなたの挑戦について、お聞かせください。</h2>
            <p>実施目的や目標に合わせたプランをご提案します。</p>
            <a className="btn" href="/consult">
              無料個別相談に申し込む
            </a>
          </div>
        </section>
      </main>

      <div className="footer">
        &copy; 2026 KAMO FUNDING. All rights reserved.
        <LegalFooter />
      </div>
    </div>
  );
}
