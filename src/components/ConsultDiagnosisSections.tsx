'use client';

import '@/styles/consult-diagnosis.css';
import StatsBanner from '@/components/StatsBanner';
import TrackedLink from '@/components/TrackedLink';
import {
  allSuccessCases,
  caseImage,
  formatManYen,
  CASE_IMAGE_WIDTH,
  CASE_IMAGE_HEIGHT,
} from '@/lib/success-cases';
import {
  CONSULT_URL,
  CONSULT_MINUTES,
} from '@/lib/seminar-info-content';
import { PLATFORM_FEE_SHORT } from '@/lib/site-fees';

/**
 * 無料個別診断45分の中身（②無料診断で分かること／④実績・成功事例／⑤45分の流れ）。
 *
 * 2026-12-07 t iku指示「/consult を押すと開く今のページに、セミナー情報ページの
 * 上部（スクショ）をごっそり移動」:
 *   /seminar-info の ②④⑤ をこのコンポーネントに切り出し、/consult の
 *   見出し（ヒーロー）とフォームの間に差し込む。/seminar-info 側からは取り除く
 *   （＝移動。両方には残さない）。
 *
 * 🔴 文言・数値・GA4イベント名は移動前のまま（言い換えない）。
 *    - 実績の数字は StatsBanner（src/lib/site-stats.ts）が正
 *    - 成功事例は success-cases.ts が正（slug と分野名だけここで選ぶ）
 *    - cta_click の position は 'consult'（移動前と同じ）
 *
 * 🔴 スタイルは seminar-info.css をそのまま読まず、同じ見た目を
 *    .consult-diag 配下に閉じた consult-diagnosis.css で持つ。
 *    seminar-info.css はページ全体（* / body / .container / .form-card 等）に
 *    効く非スコープのCSSなので、/consult に読み込むとフォームの意匠が崩れる。
 *
 * @param ctaHref 予約CTA（②の本文中ボタン・⑤末尾のバナー）の飛び先。
 *   同じページにフォームがある場合（/consult）は '#apply' を渡す。
 *   省略時は /consult（別ページから使う場合）。
 */
const FEATURED_CASES = [
  { slug: 'tenmeikaika', label: '新商品' },
  { slug: 'akahoshi', label: '店舗開業' },
  { slug: 'nakajima01', label: '出版' },
] as const;

/** ②無料診断で分かること（2026-11-22 t iku原稿の5項目） */
const CONSULT_POINTS = [
  'あなたの企画にクラファンが適しているか',
  '目標金額とリターンの考え方',
  '公開前に必要な準備',
  '応援してくれる人を集めるための方法',
  '掲載までの流れと必要な費用',
];

/** ⑤無料個別診断45分の流れ（3ステップ） */
const FLOW_STEPS = [
  { title: '予約', body: 'カレンダーから日時を選ぶ' },
  { title: '当日伺うこと！', body: '実施アイディア／集めたい金額／時期など' },
  { title: `オンライン${CONSULT_MINUTES}分`, body: 'Zoomで直接お話しします' },
];

export default function ConsultDiagnosisSections({
  ctaHref = CONSULT_URL,
}: {
  ctaHref?: string;
}) {
  /** 同じページ内のフォームへ移る場合だけ別タブにしない */
  const samePage = ctaHref.startsWith('#');

  const featuredCases = FEATURED_CASES.flatMap(({ slug, label }) => {
    const found = allSuccessCases().find(c => c.slug === slug);
    if (!found || !('heading' in found)) return [];
    return [{ slug, label, heading: found.heading, raised: found.raised }];
  });

  return (
    <div className="consult-diag">
      {/* ===== ② 無料診断で分かること（2026-11-22 t iku原稿） ===== */}
      <section className="learn">
        <div className="container">
          <div className="learn-title"><h2>無料診断で<span className="accent">分かること</span></h2></div>
          <div className="learn-list learn-list--simple">
            {CONSULT_POINTS.map(item => (
              <div className="learn-item" key={item}>
                <div className="kamo-icon kamo-icon-check sm"></div>
                <div><p>{item}</p></div>
              </div>
            ))}
          </div>
          <p className="learn-lead">まずは企画段階でも構いません。</p>
          <div className="hero-cta-row learn-cta-row">
            <TrackedLink
              href={ctaHref}
              {...(samePage ? {} : { target: '_blank', rel: 'noopener noreferrer' })}
              className="hero-cta hero-cta--main"
              event="cta_click"
              params={{ position: 'consult' }}
            >
              <span>無料個別診断45分を予約する</span>
            </TrackedLink>
          </div>
          <p className="learn-note">オンライン開催・診断無料</p>
          <p className="learn-note">※掲載手数料は{PLATFORM_FEE_SHORT}。有償サポートは料金メニューのプランから選べます。</p>
        </div>
      </section>

      {/* ===== ④ 実績・成功事例（2026-11-22 t iku指示） =====
          旧「17億円・95%」の数値表示は廃止し、3ページ共通の StatsBanner に統一。
          成功事例は新商品・店舗開業・出版から1件ずつ、/success の該当アンカーへ送る。 */}
      <section className="results">
        <div className="container">
          <div className="results-title"><h2>実績・<span className="accent">成功事例</span></h2></div>
          <StatsBanner className="results-stats-banner" />
          <div className="results-grid">
            {featuredCases.map(c => (
              <a
                key={c.slug}
                href={`/success#${c.slug}`}
                className="result-card result-card--case"
              >
                <span className="result-card-media">
                  <img
                    src={caseImage(c.slug)}
                    alt={`${c.heading}（プロジェクトのメイン画像）`}
                    width={CASE_IMAGE_WIDTH}
                    height={CASE_IMAGE_HEIGHT}
                    loading="lazy"
                    className="result-card-image"
                  />
                </span>
                <span className="result-card-label">{c.label}</span>
                <h3 className="result-card-title">{c.heading}</h3>
                <span className="result-card-nums">
                  <span className="result-card-raised-label">支援総額</span>
                  <span className="result-card-raised">{formatManYen(c.raised)}</span>
                </span>
              </a>
            ))}
          </div>
          <p className="results-more"><a href="/success">成功事例をすべて見る →</a></p>
        </div>
      </section>

      {/* ===== ⑤ 無料個別診断45分の流れ ===== */}
      <section className="flow">
        <div className="container">
          <div className="flow-title"><h2>無料個別診断45分の<span className="accent">流れ</span></h2></div>
          <ol className="flow-list">
            {FLOW_STEPS.map((step, i) => (
              <li className="flow-step" key={step.title}>
                <span className="flow-num">{i + 1}</span>
                <h3>{step.title}</h3>
                <p>
                  {step.body.split('／').map((seg, si, arr) => (
                    <span key={si}><span className="flow-body-seg">{seg}</span>{si < arr.length - 1 ? '／' : ''}</span>
                  ))}
                </p>
              </li>
            ))}
          </ol>

          {/* 2026-11-02 t iku指示: 無料個別診断45分の流れの下に予約バナー
              2026-12-07: /consult では同じページのフォーム（#apply）へ移す */}
          <TrackedLink
            href={ctaHref}
            {...(samePage ? {} : { target: '_blank', rel: 'noopener noreferrer' })}
            className="seminar-flow-banner"
            event="cta_click"
            params={{ position: 'consult' }}
          >
            <span className="seminar-flow-banner-text">無料個別診断45分を予約する<span className="seminar-flow-banner-arrow">→</span></span>
            <span className="seminar-flow-banner-note">無料・{CONSULT_MINUTES}分・オンライン</span>
          </TrackedLink>
        </div>
      </section>
    </div>
  );
}
