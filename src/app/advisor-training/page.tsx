import type { Metadata } from 'next';
import SiteHeader from '@/components/SiteHeader';
import LegalFooter from '@/components/LegalFooter';
import LegalMarkdown from '@/components/LegalMarkdown';
import AdvisorTrainingForm from './AdvisorTrainingForm';
import '@/styles/legal-doc.css';
import '@/styles/advisor-training.css';
import { LEGAL_DOCS } from '@/lib/legal-docs';
import {
  ADVISOR_CAPACITY_LABEL,
  ADVISOR_CONDITIONS,
  ADVISOR_CONDITIONS_NOTES,
  ADVISOR_COURSE,
  ADVISOR_CURRICULUM,
  ADVISOR_CURRICULUM_HEADING,
  ADVISOR_HERO_SUB,
  ADVISOR_FEE_TAX_LABEL,
  ADVISOR_INDEXABLE,
  ADVISOR_NOTICES,
  ADVISOR_STATS,
  ADVISOR_STATS_CARDS,
  ADVISOR_STATS_HEADLINE_AMOUNT,
  ADVISOR_STATS_HEADLINE_COUNT,
  ADVISOR_STATS_PERIOD_LABEL,
  ADVISOR_STATS_SCOPE_LABEL,
  ADVISOR_TARGET,
  ADVISOR_TOKUSHOHO_SUPPLEMENT,
} from '@/lib/advisor-training-content';

/**
 * /advisor-training — クラウドファンディングアドバイザー養成講座 第1期の募集ページ。
 *
 * 2026-12-13 t iku 指示（Spark 経由）で新設。既存サイト（crowdfunding.co.jp）に
 * 1枚追加する。構成は指示の順（見出し → 誰向け → 学ぶこと → 実績 → 受講の条件 →
 * 申込フォーム → 注意書き → 特商法表記）。
 *
 * 🔴 文言・数値は src/lib/advisor-training-content.ts、実績は site-stats.ts /
 *    top-lp-content.ts の定数だけを参照する（このファイルに数字を直書きしない）。
 * 🔴 ナビ（SiteHeader の NAV_ITEMS）には**入れていない**。公開時に判断する。
 * 🔴 公開は ADVISOR_INDEXABLE で制御（12/22 に true）。URLは /advisor-training。
 */
export const metadata: Metadata = {
  title: `${ADVISOR_COURSE.title}｜KAMOファンディング`,
  description:
    `${ADVISOR_COURSE.startsOn}開講・${ADVISOR_COURSE.duration}・${ADVISOR_CAPACITY_LABEL}。` +
    '案件の見方・見積り・進行・支援者を集める型を、クラウドファンディングの実務として学ぶ講座です。',
  robots: ADVISOR_INDEXABLE ? undefined : { index: false, follow: false },
};

export default function AdvisorTrainingPage() {
  return (
    <>
      <SiteHeader current="/advisor-training" cta={{ href: '#apply', label: '申し込む' }} />

      <main className="adv-page">
        {/* ① 見出し */}
        <section className="adv-hero">
          <div className="adv-container">
            <span className="adv-badge">
              {ADVISOR_COURSE.term} 募集
              <span className="adv-badge-sep" aria-hidden="true">
                ／
              </span>
              {ADVISOR_CAPACITY_LABEL}
            </span>
            <h1>
              クラウドファンディング
              <br className="adv-br-pc" />
              アドバイザー養成講座
              <span className="adv-h1-term"> {ADVISOR_COURSE.term}</span>
            </h1>
            <p className="adv-hero-sub">{ADVISOR_HERO_SUB}</p>
            <p className="adv-hero-lead">
              クラウドファンディングの案件を「見る・見積もる・進める」実務を、
              半年かけて身につける講座です。
            </p>
            <div className="adv-hero-meta">
              <div className="adv-hero-meta-item">
                <span className="adv-hero-meta-label">受講料</span>
                <span className="adv-hero-meta-value">{ADVISOR_FEE_TAX_LABEL}</span>
              </div>
              <div className="adv-hero-meta-item">
                <span className="adv-hero-meta-label">一次締め</span>
                <span className="adv-hero-meta-value">{ADVISOR_COURSE.firstDeadline}</span>
              </div>
              <div className="adv-hero-meta-item">
                <span className="adv-hero-meta-label">開講</span>
                <span className="adv-hero-meta-value">{ADVISOR_COURSE.startsOn}</span>
              </div>
            </div>
            <a className="adv-hero-cta" href="#apply">
              受講の条件とお申し込みを見る
            </a>
          </div>
        </section>

        {/* ② 誰向け */}
        <section className="adv-section" id="who">
          <div className="adv-container">
            <p className="adv-eyebrow">こんな方へ</p>
            <h2 className="adv-h2">{ADVISOR_TARGET.heading}</h2>
            <p className="adv-lead">{ADVISOR_TARGET.lead}</p>
            <ul className="adv-check-list">
              {ADVISOR_TARGET.items.map(item => (
                <li key={item}>
                  <span className="adv-check" aria-hidden="true">
                    ✓
                  </span>
                  {item}
                </li>
              ))}
            </ul>
            <p className="adv-note">{ADVISOR_TARGET.note}</p>
          </div>
        </section>

        {/* ③ 学ぶこと */}
        <section className="adv-section adv-section--alt" id="curriculum">
          <div className="adv-container">
            <p className="adv-eyebrow">学ぶこと</p>
            <h2 className="adv-h2">{ADVISOR_CURRICULUM_HEADING}</h2>
            <ol className="adv-curriculum">
              {ADVISOR_CURRICULUM.map(item => (
                <li key={item.no} className="adv-curriculum-item">
                  <div className="adv-curriculum-head">
                    <span className="adv-curriculum-no" aria-hidden="true">
                      {item.no}
                    </span>
                    <div>
                      <h3>{item.name}</h3>
                      <p className="adv-curriculum-lead">{item.lead}</p>
                    </div>
                  </div>
                  <ul className="adv-curriculum-points">
                    {item.points.map(point => (
                      <li key={point}>{point}</li>
                    ))}
                  </ul>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* ④ 実績 */}
        <section className="adv-section" id="results">
          <div className="adv-container">
            <p className="adv-eyebrow">実績</p>
            <h2 className="adv-h2">
              {ADVISOR_STATS_PERIOD_LABEL}・{ADVISOR_STATS_SCOPE_LABEL}
              {ADVISOR_STATS_HEADLINE_COUNT}
              <span className="adv-nowrap">{ADVISOR_STATS_HEADLINE_AMOUNT}</span>
            </h2>

            <div className="adv-stats">
              {ADVISOR_STATS_CARDS.map(item => (
                <div key={item.label} className="adv-stat">
                  <span className="adv-stat-value">
                    {item.value}
                    <span className="adv-stat-unit">{item.unit}</span>
                  </span>
                  <span className="adv-stat-label">{item.label}</span>
                </div>
              ))}
            </div>
            <p className="adv-stats-note">{ADVISOR_STATS.twoSiteNote}</p>

            <div className="adv-stats-kamo">
              <p className="adv-stats-kamo-title">KAMOファンディング単独（{ADVISOR_STATS.asOf}）</p>
              <dl>
                {ADVISOR_STATS.kamo.map(row => (
                  <div key={row.label} className="adv-stats-kamo-row">
                    <dt>{row.label}</dt>
                    <dd>{row.value}</dd>
                  </div>
                ))}
              </dl>
            </div>

            <p className="adv-note">{ADVISOR_STATS.definition}</p>
            <p className="adv-note adv-note--strong">{ADVISOR_STATS.pastResultNote}</p>
          </div>
        </section>

        {/* ⑤ 受講の条件 */}
        <section className="adv-section adv-section--alt" id="conditions">
          <div className="adv-container">
            <p className="adv-eyebrow">受講の条件</p>
            <h2 className="adv-h2">
              {ADVISOR_FEE_TAX_LABEL}／{ADVISOR_CAPACITY_LABEL}
            </h2>
            <dl className="adv-conditions">
              {ADVISOR_CONDITIONS.map(row => (
                <div key={row.label} className="adv-conditions-row">
                  <dt>{row.label}</dt>
                  <dd>{row.value}</dd>
                </div>
              ))}
            </dl>
            <ul className="adv-note-list">
              {ADVISOR_CONDITIONS_NOTES.map(note => (
                <li key={note}>{note}</li>
              ))}
            </ul>
          </div>
        </section>

        {/* ⑥ 申込フォーム */}
        <section className="adv-section adv-section--form" id="apply">
          <div className="adv-container">
            <p className="adv-eyebrow">お申し込み</p>
            <AdvisorTrainingForm />
          </div>
        </section>

        {/* ⑦ 注意書き */}
        <section className="adv-section adv-notice" id="notice">
          <div className="adv-container">
            <h2 className="adv-notice-heading">ご確認ください</h2>
            <ul>
              {ADVISOR_NOTICES.map(text => (
                <li key={text}>{text}</li>
              ))}
            </ul>
          </div>
        </section>

        {/* ⑧ 特商法表記（既存の表記を流用） */}
        <section className="adv-section adv-tokushoho" id="tokushoho">
          <div className="adv-container">
            <h2 className="adv-h2">特定商取引法に基づく表記</h2>
            <p className="adv-lead">
              本講座の販売条件は以下のとおりです。販売事業者・所在地・連絡先などの共通事項は、
              <a href="/tokushoho">特定商取引法に基づく表記</a>の全文をご確認ください。
            </p>
            <dl className="adv-conditions adv-conditions--supplement">
              {ADVISOR_TOKUSHOHO_SUPPLEMENT.rows.map(row => (
                <div key={row.label} className="adv-conditions-row">
                  <dt>{row.label}</dt>
                  <dd>{row.value}</dd>
                </div>
              ))}
            </dl>
            <p className="adv-tokushoho-links">
              <a href="/cancellation">キャンセルポリシー</a>
              <a href="/terms">利用規約</a>
              <a href="/privacy">プライバシーポリシー</a>
            </p>
            <details className="adv-tokushoho-details">
              <summary>共通事項（販売事業者・お支払い方法・キャンセルなど）を開く</summary>
              <LegalMarkdown markdown={LEGAL_DOCS.tokushoho.markdown} />
            </details>
          </div>
        </section>
      </main>

      <LegalFooter />
    </>
  );
}
