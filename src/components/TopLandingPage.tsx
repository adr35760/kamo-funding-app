'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import '@/styles/top-lp.css';
import SiteHeader from '@/components/SiteHeader';
import StatsBanner from '@/components/StatsBanner';
import LegalFooter from '@/components/LegalFooter';
import MentorsSection from '@/components/MentorsSection';
import { CONSULT_URL, CONSULT_MINUTES } from '@/lib/seminar-info-content';
import {
  LP_CARDS,
  LP_BRAND,
  LP_EMPATHY,
  LP_FINAL,
  LP_FOLLOW,
  LP_FORM,
  LP_HERO,
  LP_REASONS,
  LP_SECTION_LABELS,
  LP_STEPS,
  LP_SUCCESS,
  LP_SUPPORT,
  LP_TRUST,
  type LpCard,
  type LpSuccessCategory,
} from '@/lib/top-lp-content';
import {
  allSuccessCases,
  caseImage,
  formatManYen,
  CASE_IMAGE_WIDTH,
  CASE_IMAGE_HEIGHT,
} from '@/lib/success-cases';
import {
  CONSULT_CATEGORIES,
  CONSULT_SUMMARY_MAX,
  validateConsult,
  type ConsultCategory,
} from '@/lib/consult-shared';
import { TOP_FAQ } from '@/lib/top-faq';
import { track, type CtaPosition } from '@/lib/analytics';

/**
 * トップページ（/）の本体 — LP実装仕様書 v1.1 の Z1〜Z6＋相談フォーム。
 *
 * 🔴 ルート側（src/app/page.tsx）は**サーバーコンポーネント**にして
 *    `/` 専用の title / description を持たせている（layout.tsx は共通のまま）。
 *    そのため画面本体はここに分離し、'use client' はこのファイルにだけ付ける。
 *
 * 構成（§2）:
 *   Z1 ファーストビュー / Z2 共感 / Z3 分岐ハブ（4カード）/ Z4 信頼性 /
 *   Z5 最終CTA / 相談フォーム（§10）/ Z6 追従CTA
 *
 * 🔴 触らないもの（PM指示 2026-10-27）:
 *   SiteHeader（ヘッダーCTAは現行のまま）・LegalFooter・他ページ・vercel.json。
 *   デザイントークンはこのページ内（.tlp-page）に閉じて定義し、globals.css は触らない。
 *
 * 🔴 未確定値は src/lib/top-lp-content.ts に集約する（本文にベタ書きしない）。
 */

/** TODO(t iku確認中: 仕様書§7は「30分」。実際の予約枠は45分のため定数で表示／PM判断 2026-10-27) */
const FINAL_NOTE = `クラファン事業資金づくり診断（無料${CONSULT_MINUTES}分）。経験豊富なアドバイザーが対応します`;

/**
 * Z3.5 成功事例カード（2026-11-22 t iku指示 / 2026-12-04 追加）。
 * 事例の本文・金額・画像は success-cases.ts が正。ここでは slug で引き当てるだけ。
 * 🔴 カードに出す値は success-cases.ts のフィールドをそのまま使う（要約・換算もしない）。
 */
type SuccessCaseCard = {
  slug: string;
  label: string;
  category: LpSuccessCategory;
  heading: string;
  summary: string;
  goal: number;
  raised: number;
  supporters: number;
  voice?: string;
  voiceLabel?: string;
};
const SUCCESS_CASES: SuccessCaseCard[] = LP_SUCCESS.items.flatMap(({ slug, label, category }) => {
  const found = allSuccessCases().find(c => c.slug === slug);
  if (!found || !('heading' in found)) return [];
  return [
    {
      slug,
      label,
      category,
      heading: found.heading,
      summary: found.summary,
      goal: found.goal,
      raised: found.raised,
      supporters: found.supporters,
      voice: found.voice,
      voiceLabel: found.voiceLabel,
    },
  ];
});

/**
 * FAQの回答に含まれる金額（20万円・78万円・1,000円 など）を、
 * 行の途中で折り返さない span に包む。WebKit は「20」と「万円」の間で改行するため。
 * 🔴 文字列そのものは変えない（JSON-LD は元の文字列を使う）。
 */
const AMOUNT_PATTERN = /(\d[\d,]*(?:万円|円))/g;
const AMOUNT_ONLY = /^\d[\d,]*(?:万円|円)$/;
function withNowrapAmounts(text: string) {
  return text.split(AMOUNT_PATTERN).map((part, i) =>
    AMOUNT_ONLY.test(part) ? (
      <span className="tlp-faq-nowrap" key={i}>
        {part}
      </span>
    ) : (
      <span key={i}>{part}</span>
    )
  );
}

type SubmitState = 'idle' | 'submitting' | 'error' | 'done';

export default function TopLandingPage() {
  const formRef = useRef<HTMLElement | null>(null);
  const startedRef = useRef(false);
  const [showFollow, setShowFollow] = useState(false);
  const [category, setCategory] = useState<ConsultCategory>(CONSULT_CATEGORIES[0]);
  const [formEntrance] = useState<number>(1);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [summary, setSummary] = useState('');
  const [agree, setAgree] = useState(false);
  const [status, setStatus] = useState<SubmitState>('idle');
  const [errors, setErrors] = useState<string[]>([]);
  /** 成功事例のカテゴリー絞り込み（2026-12-04 t iku指示） */
  const [successFilter, setSuccessFilter] = useState<LpSuccessCategory>('all');

  // ===== 計測（§11）: GA4は任意。IDが無くてもエラーにしない =====
  useEffect(() => {
  }, []);

  // ===== Z6 追従CTA: スクロール50%（半画面）超で初回表示 =====
  useEffect(() => {
    const onScroll = () => {
      if (window.scrollY > window.innerHeight * 0.5) setShowFollow(true);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  // ===== scroll_depth（25/50/75/100%・各1回） =====
  useEffect(() => {
    const fired = new Set<number>();
    const onScroll = () => {
      const doc = document.documentElement;
      const max = doc.scrollHeight - window.innerHeight;
      const ratio = max <= 0 ? 1 : (window.scrollY / max) * 100;
      for (const percent of [25, 50, 75, 100]) {
        if (ratio >= percent && !fired.has(percent)) {
          fired.add(percent);
          track('scroll_depth', { percent });
        }
      }
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  /**
   * 相談CTAの計測（2026-11-22 t iku指示）。
   * 🔴 遷移先はすべて予約前アンケート（CONSULT_URL=/consult）なので、クリックを記録して
   *    そのままリンクを開かせる（preventDefault しない）。
   *    2026-11-24: カレンダー直行をやめ、アンケート入力を挟む。
   *    位置は置き場所ごとに分ける（fv / cases / support / trust / steps / follow / form）。
   */
  const trackCta = useCallback(
    (position: CtaPosition) => () => {
      track('cta_click', { position });
    },
    []
  );

  /** カードのクリック。①②③④すべてカード全体がクリック領域（§5.1） */
  const onCardClick = useCallback(
    (card: LpCard) => () => {
      track('cta_click', { entrance: card.id, position: 'hub' });
    },
    []
  );

  /**
   * 成功事例カードのクリック（2026-12-04）。
   * 🔴 送るのは事例ID（slug）だけ。個人情報は載せない。
   */
  const onSuccessCaseClick = useCallback(
    (slug: string) => () => {
      track('success_case_click', { case_id: slug });
    },
    []
  );

  /** 絞り込みタブ。押したカテゴリーだけを残す（「すべて」で全件） */
  const successCases =
    successFilter === 'all'
      ? SUCCESS_CASES
      : SUCCESS_CASES.filter(item => item.category === successFilter);

  /** フォーム最初のフィールドにフォーカスした時だけ form_start を送る */
  const onFormStart = useCallback(() => {
    if (startedRef.current) return;
    startedRef.current = true;
    track('form_start', { entrance: formEntrance });
  }, [formEntrance]);

  const onSubmit = useCallback(
    async (e: React.FormEvent<HTMLFormElement>) => {
      e.preventDefault();
      // 予約前の質問窓口として使われたことを位置「form」で記録する
      track('cta_click', { position: 'form' });
      const payload = {
        name,
        email,
        phone,
        category,
        summary,
        agree,
        entrance: formEntrance,
        source: 'top-lp',
      };

      const checked = validateConsult(payload);
      if (!checked.ok) {
        setErrors(checked.errors);
        setStatus('error');
        return;
      }

      setStatus('submitting');
      setErrors([]);
      try {
        const res = await fetch('/api/consult', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const data = (await res.json().catch(() => ({}))) as { ok?: boolean; errors?: string[] };
        if (!res.ok || !data.ok) {
          setErrors(
            data.errors && data.errors.length > 0
              ? data.errors
              : ['送信に失敗しました。時間をおいてもう一度お試しください']
          );
          setStatus('error');
          return;
        }
        track('form_submit', { entrance: formEntrance });
        setStatus('done');
        formRef.current?.scrollIntoView({ block: 'start' });
      } catch {
        setErrors(['通信エラーで送信できませんでした。電波の良い場所でもう一度お試しください']);
        setStatus('error');
      }
    },
    [name, email, phone, category, summary, agree, formEntrance]
  );

  const submitting = status === 'submitting';

  return (
    <div className="tlp-page">
      {/* ヘッダーCTAは現行のまま（PM指示） */}
      <SiteHeader
        current="/"
        cta={{
          href: CONSULT_URL,
          // 2026-12-01 t iku指示: FVの赤CTAと同じ文言。ヘッダーでは2行に折り返す（\n は pre-line で改行）
          label: `自分の企画で資金がつくれるのか？\n個別相談応募（${CONSULT_MINUTES}分）`,
        }}
      />

      <main>

        {/* ===== Z1 ファーストビュー =====
            2026-12-03 t iku指示: 「未来の訴求＋実績3つ＋無料診断CTA」で作り直し。
            見出しは画像に焼き込まず、この h1（HTML）が正。 */}
        <section className="tlp-hero" aria-label="KAMOファンディング">
          <div className="tlp-hero-frame">
            {/* KVはLCP。寸法を明示してレイアウトシフトを防ぐ */}
            <img
              className="tlp-hero-img"
              src={LP_HERO.image}
              alt={LP_HERO.imageAlt}
              width={1759}
              height={988}
              fetchPriority="high"
            />
            <div className="tlp-hero-copy2">
              <p className="tlp-hero-eyebrow">{LP_HERO.eyebrow}</p>
              {/* 2026-12-03 t iku指示: 見出しは2行固定（改行位置をJSXで明示＝Safariの語中折れ回避） */}
              <h1 className="tlp-hero-h1">
                {LP_HERO.titleLines.map(line => (
                  <span className="tlp-hero-h1-line" key={line}>
                    {line}
                  </span>
                ))}
              </h1>
              <p className="tlp-hero-h2">{LP_HERO.sub}</p>
              {/* 2026-12-03 t iku指示: 実績3つを数字を大きく横並びで見せる（基準の注記を必ず併記） */}
              <div className="tlp-hero-stats" aria-label="クラウドファンディング支援実績">
                {LP_HERO.stats.items.map(item => (
                  <div className="tlp-hero-stat" key={item.label}>
                    <p className="tlp-hero-stat-value">
                      {item.value}
                      <span className="tlp-hero-stat-unit">{item.unit}</span>
                    </p>
                    <p className="tlp-hero-stat-label">{item.label}</p>
                  </div>
                ))}
              </div>
              <p className="tlp-hero-stats-note">{LP_HERO.stats.note}</p>
              <div className="tlp-hero-ctas">
                <div className="tlp-hero-maincta">
                  <a
                    className="tlp-btn tlp-btn-primary tlp-hero-cta tlp-hero-cta-main"
                    href={LP_HERO.ctaHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={trackCta('fv')}
                  >
                    {/* 2026-12-01: 光のスイープを文字の下に敷くためラベルを1つの箱にまとめる */}
                    <span className="tlp-hero-cta-label">{LP_HERO.cta}</span>
                    <span className="tlp-hero-cta-arrow" aria-hidden="true">
                      →
                    </span>
                  </a>
                  <p className="tlp-hero-cta-note">{LP_HERO.ctaNote}</p>
                </div>
                {/* 2026-12-01 t iku指示: 45分診断CTAのすぐ下にリアルセミナー告知バナー */}
                <a
                  className="tlp-hero-eventbanner"
                  href={LP_HERO.realSeminarBanner.href}
                  onClick={() => track('real_seminar_banner_click', { position: 'fv' })}
                >
                  {/* 2026-12-01 t iku指示: 文字が横から流れる（同じ文字を2つ並べて継ぎ目なしでループ） */}
                  <span className="tlp-hero-eventbanner-marquee">
                    <span className="tlp-hero-eventbanner-track">
                      <span className="tlp-hero-eventbanner-text">
                        {LP_HERO.realSeminarBanner.text}
                      </span>
                      <span className="tlp-hero-eventbanner-text" aria-hidden="true">
                        {LP_HERO.realSeminarBanner.text}
                      </span>
                    </span>
                  </span>
                  <span className="tlp-hero-eventbanner-cta">
                    {LP_HERO.realSeminarBanner.cta}
                    <span className="tlp-hero-eventbanner-arrow" aria-hidden="true">
                      →
                    </span>
                  </span>
                </a>
                {/* 2026-11-19 t iku指示: 説明会導線は赤バナーで目立たせる */}
                <a className="tlp-hero-redbanner" href={LP_HERO.subCtaHref}>
                  <span className="tlp-hero-redbanner-lead">{LP_HERO.subCtaLead}</span>
                  <span className="tlp-hero-redbanner-main">{LP_HERO.subCta}</span>
                  <span className="tlp-hero-redbanner-arrow" aria-hidden="true">
                    →
                  </span>
                </a>
              </div>
              <p className="tlp-hero-note">{LP_HERO.note}</p>
            </div>
          </div>
        </section>

        {/* ===== Z1.5 実績（2026-11-22 t iku指示: 構想より前に置く） =====
            2026-11-21 t iku指示: 3ページ共通の StatsBanner（コンパクトな横長） */}
        <section className="tlp-stats" aria-label="クラウドファンディング支援実績">
          <div className="tlp-inner">
            <StatsBanner className="tlp-stats-banner" />
          </div>
        </section>

        {/* ===== Z2 共感（2026-12-04 心理導線の並べ替え：FV・実績の直後） =====
            旧 .tlp-hub の導入部（見出し・本文）を独立セクションに切り出す。
            🔴 文言は LP_EMPATHY のまま（一字も変えない）。4つの入り口はページ末尾の
            「その他の事業」へ移し、導入の1文（LP_EMPATHY.lead）だけをそこに残す。 */}
        <section className="tlp-empathy" aria-label={LP_EMPATHY.heading}>
          <div className="tlp-inner">
            <div className="tlp-hub-lead">
              <p className="tlp-eyebrow">{LP_SECTION_LABELS.empathy}</p>
              <h2 className="tlp-h2">{LP_EMPATHY.heading}</h2>
              <p className="tlp-body">{LP_EMPATHY.body}</p>
            </div>
          </div>
        </section>

        {/* ===== Z3 クラファンで実現できる未来（2026-12-04 心理導線の並べ替えでFV・共感の直後へ） =====
            共感の次に「クラファンで何ができるか（資金調達・市場検証・最初のお客様・ファン）」を見せる。
            2026-12-04 t iku指示: 3ステップを STEP1〜4（事業成長モデル）に拡張。
            STEP1＝提供中／STEP2〜4＝「今後の構想」を札で区別する。 */}
        <section className="tlp-steps" id="steps" aria-label="クラファンから、その先の事業成長へ">
          <div className="tlp-inner">
            <p className="tlp-eyebrow">{LP_SECTION_LABELS.steps}</p>
            <h2 className="tlp-steps-title">{LP_STEPS.heading}</h2>
            <div className="tlp-steps-grid">
              {LP_STEPS.items.map((step) => (
                <div className={`tlp-step${step.future ? ' is-future' : ' is-current'}`} key={step.no}>
                  <div className="tlp-step-head">
                    <span className="tlp-step-no" aria-hidden="true">
                      <span className="tlp-step-no-label">{LP_STEPS.stepLabel}</span>
                      {step.no}
                    </span>
                    <span className={`tlp-step-tag${step.future ? '' : ' is-current'}`}>
                      {step.future ? LP_STEPS.futureTag : LP_STEPS.currentTag}
                    </span>
                  </div>
                  <h3 className="tlp-step-title">{step.title}</h3>
                  {step.detail ? <p className="tlp-step-detail">{step.detail}</p> : null}
                  <p className="tlp-step-body">{step.body}</p>
                </div>
              ))}
            </div>
            <p className="tlp-steps-note">{LP_STEPS.note}</p>
            <div className="tlp-steps-cta">
              <a
                className="tlp-btn tlp-btn-primary tlp-btn-lg"
                href={CONSULT_URL}
                target="_blank"
                rel="noopener noreferrer"
                onClick={trackCta('steps')}
              >
                {LP_STEPS.cta}
              </a>
            </div>
          </div>
        </section>

        {/* ===== Z3.4 選ばれる5つの理由（2026-12-04 t iku指示） =====
            配置: 共感→未来のあと・成功事例の前（興味→信頼）。2026-12-04 並べ替えで据え置き。
            文言・根拠は top-lp-content.ts の LP_REASONS に集約。 */}
        <section className="tlp-reasons" aria-label={LP_REASONS.heading}>
          <div className="tlp-inner">
            <p className="tlp-eyebrow">{LP_SECTION_LABELS.reasons}</p>
            <h2 className="tlp-h2 tlp-reasons-h2">{LP_REASONS.heading}</h2>
            <p className="tlp-reasons-lead">
              {LP_REASONS.leadLines.map((line) => (
                <span className="tlp-reasons-lead-line" key={line}>{line}</span>
              ))}
            </p>
            <ol className="tlp-reasons-list">
              {LP_REASONS.items.map((item) => (
                <li className="tlp-reason" key={item.no}>
                  <span className="tlp-reason-no" aria-hidden="true">{item.no}</span>
                  <div className="tlp-reason-body">
                    <h3 className="tlp-reason-title">
                      <span className={`kamo-icon ${item.icon}`} aria-hidden="true" />
                      <span>{item.title}</span>
                    </h3>
                    <p className="tlp-reason-text">{item.body}</p>
                  </div>
                </li>
              ))}
            </ol>
            <div className="tlp-reasons-closing">
              <p className="tlp-reasons-message">
                {LP_REASONS.closingLines.map((line) => (
                  <span className="tlp-reasons-message-line" key={line}>{line}</span>
                ))}
              </p>
              <div className="tlp-reasons-cta">
                <a
                  className="tlp-btn tlp-btn-primary"
                  href={LP_REASONS.ctaHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={trackCta('reasons')}
                >
                  {LP_REASONS.cta}
                </a>
                <span className="tlp-cta-note">{LP_REASONS.ctaNote}</span>
              </div>
            </div>
          </div>
        </section>

        {/* ===== Z3.5 成功事例への案内（2026-11-22 t iku指示: 実績の直後に追加） ===== */}
        <section className="tlp-cases" aria-label="成功事例">
          <div className="tlp-inner">
            <p className="tlp-eyebrow">{LP_SECTION_LABELS.cases}</p>
            <h2 className="tlp-h2 tlp-cases-h2">{LP_SUCCESS.heading}</h2>
            <p className="tlp-cases-lead">
              {LP_SUCCESS.leadLines.map(line => (
                <span className="tlp-cases-lead-line" key={line}>{line}</span>
              ))}
            </p>
            {/* カテゴリー絞り込み（2026-12-04 t iku指示・タブではなくボタンで軽く実装） */}
            <div className="tlp-cases-filters" role="group" aria-label="成功事例のカテゴリー">
              {LP_SUCCESS.filters.map(filter => (
                <button
                  type="button"
                  key={filter.id}
                  className={`tlp-case-filter${successFilter === filter.id ? ' is-active' : ''}`}
                  aria-pressed={successFilter === filter.id}
                  onClick={() => {
                    setSuccessFilter(filter.id);
                    track('success_filter', { category: filter.id });
                  }}
                >
                  {filter.label}
                </button>
              ))}
            </div>
            <div className="tlp-cases-grid">
              {successCases.map(item => (
                <a
                  className="tlp-case"
                  href={`${LP_SUCCESS.href}#${item.slug}`}
                  key={item.slug}
                  onClick={onSuccessCaseClick(item.slug)}
                >
                  <span className="tlp-case-media">
                    <img
                      className="tlp-case-img"
                      src={caseImage(item.slug)}
                      alt={`${item.heading}（プロジェクトのメイン画像）`}
                      width={CASE_IMAGE_WIDTH}
                      height={CASE_IMAGE_HEIGHT}
                      loading="lazy"
                    />
                  </span>
                  <span className="tlp-case-body">
                    <span className="tlp-case-label">{item.label}</span>
                    <span className="tlp-case-heading">{item.heading}</span>
                    <span className="tlp-case-summary">{item.summary}</span>
                    <span className="tlp-case-figures">
                      <span className="tlp-case-raised">
                        <span className="tlp-case-raised-label">{LP_SUCCESS.cardLabels.raised}</span>
                        {formatManYen(item.raised)}
                      </span>
                      <span className="tlp-case-goal">
                        {LP_SUCCESS.cardLabels.goal} {formatManYen(item.goal)}
                        <span className="tlp-case-sep" aria-hidden="true">
                          ／
                        </span>
                        {LP_SUCCESS.cardLabels.supporters}{' '}
                        {item.supporters.toLocaleString('ja-JP')}人
                      </span>
                    </span>
                    {item.voice && (
                      <span className="tlp-case-voice">
                        <span className="tlp-case-voice-label">{item.voiceLabel ?? '実行者の言葉'}</span>
                        <span className="tlp-case-voice-text">{item.voice}</span>
                      </span>
                    )}
                    <span className="tlp-case-more">
                      {LP_SUCCESS.cardLabels.more}
                      <span className="tlp-case-more-arrow" aria-hidden="true">
                        →
                      </span>
                    </span>
                  </span>
                </a>
              ))}
            </div>
            <div className="tlp-cases-cta">
              <div className="tlp-cases-cta-item">
                <a
                  className="tlp-btn tlp-btn-primary"
                  href={CONSULT_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={trackCta('cases')}
                >
                  {LP_SUCCESS.consultCta}
                </a>
                <span className="tlp-cta-note">{LP_SUCCESS.consultNote}</span>
              </div>
              <div className="tlp-cases-cta-item">
                <a className="tlp-btn tlp-btn-outline" href={LP_SUCCESS.href} onClick={trackCta('success')}>
                  {LP_SUCCESS.cta}
                </a>
              </div>
            </div>
          </div>
        </section>

        {/* ===== Z6 実績（2026-12-04 心理導線の並べ替えで成功事例の直後へ） =====
            高額＋身近な成功事例で「自分にもできそう」と思った直後に、数字で裏付ける。
            🔴 数値の正は src/lib/site-stats.ts（FV直下のバナーと同じ値＝重複は許容）。 */}
        <section className="tlp-trust">
          <div className="tlp-inner">
            <h2 className="tlp-sr-only">実績</h2>
            <p className="tlp-eyebrow">{LP_SECTION_LABELS.trust}</p>
            <div className="tlp-trust-grid">
              <div className="tlp-trust-item">
                <div className="tlp-trust-value">{LP_TRUST.countLabel}</div>
                <div className="tlp-trust-label">{LP_TRUST.countNote}</div>
              </div>
              <div className="tlp-trust-item">
                <div className="tlp-trust-value">{LP_TRUST.raisedLabel}</div>
                <div className="tlp-trust-label">{LP_TRUST.raisedNote}</div>
              </div>
              <div className="tlp-trust-item">
                <div className="tlp-trust-value">{LP_TRUST.rateLabel}</div>
                <div className="tlp-trust-label">{LP_TRUST.rateNote}</div>
              </div>
            </div>
            <p className="tlp-trust-source">{LP_TRUST.source}</p>
          </div>
        </section>

        {/* ===== Z3.6 支援内容・掲載までの流れ・費用（2026-11-22 t iku承認） =====
            手数料は利用規約 第4条と一致（総支援額の20%・税別・その他無料）。
            数値は src/lib/site-fees.ts が唯一の情報源。 */}
        <section className="tlp-support" aria-label={LP_SUPPORT.heading}>
          <div className="tlp-inner">
            <p className="tlp-eyebrow">{LP_SECTION_LABELS.support}</p>
            <h2 className="tlp-h2">{LP_SUPPORT.heading}</h2>
            <p className="tlp-support-lead">{LP_SUPPORT.lead}</p>

            <div className="tlp-support-block">
              <h3 className="tlp-support-title">{LP_SUPPORT.servicesHeading}</h3>
              <div className="tlp-support-services">
                {LP_SUPPORT.services.map((service, i) => (
                  <div className="tlp-support-service" key={service.title}>
                    <span className="tlp-support-service-no" aria-hidden="true">
                      {String(i + 1).padStart(2, '0')}
                    </span>
                    <span className={`kamo-icon ${service.icon} tlp-support-service-icon`} aria-hidden="true" />
                    <h4>{service.title}</h4>
                    <p>{service.body}</p>
                  </div>
                ))}
              </div>
              <p className="tlp-support-note">{LP_SUPPORT.servicesNote}</p>
            </div>

            <div className="tlp-support-block">
              <h3 className="tlp-support-title">{LP_SUPPORT.flowHeading}</h3>
              <ol className="tlp-support-flow">
                {LP_SUPPORT.flow.map((step, i) => (
                  <li className="tlp-support-step" key={step.title}>
                    <span className="tlp-support-step-label" aria-hidden="true">
                      STEP {String(i + 1).padStart(2, '0')}
                    </span>
                    <span className="tlp-support-step-no" aria-hidden="true">
                      {i + 1}
                    </span>
                    <h4>{step.title}</h4>
                    <p>{step.body}</p>
                  </li>
                ))}
              </ol>
              <p className="tlp-support-note">{LP_SUPPORT.flowNote}</p>
            </div>

            <div className="tlp-support-block" id="fee">
              <div className="tlp-support-title-row">
                <h3 className="tlp-support-title">{LP_SUPPORT.feeHeading}</h3>
                {/* 2026-12-03 t iku指示: 費用の箇所から料金メニューへ */}
                <a className="tlp-support-detail-link" href={LP_SUPPORT.feeLink.href}>
                  {LP_SUPPORT.feeLink.label}
                  <span className="tlp-support-detail-arrow" aria-hidden="true">
                    →
                  </span>
                </a>
              </div>
              <dl className="tlp-support-fees">
                {LP_SUPPORT.fees.map(fee => {
                  /* 2026-12-03 t iku指示: 料金メニューで価格が決まった項目は、その場から /menu へ飛べる */
                  const href = 'href' in fee ? fee.href : undefined;
                  return (
                    <div className="tlp-support-fee" key={fee.label}>
                      <dt>{fee.label}</dt>
                      <dd>
                        {href ? (
                          <a className="tlp-support-fee-value is-link" href={href}>
                            {fee.value}
                            <span className="tlp-support-fee-arrow" aria-hidden="true">
                              →
                            </span>
                          </a>
                        ) : (
                          <span className="tlp-support-fee-value">{fee.value}</span>
                        )}
                        <span className="tlp-support-fee-note">{fee.note}</span>
                      </dd>
                    </div>
                  );
                })}
              </dl>

              {/* 2026-11-22 t iku指示: 費用の下に交流会の告知を追記（黒×金） */}
              <div className="tlp-support-event">
                <span className="tlp-support-event-label">EVENT</span>
                <span className="tlp-support-event-title">{LP_SUPPORT.eventNote.title}</span>
                <span className="tlp-support-event-place">
                  <span className="tlp-support-event-star" aria-hidden="true">
                    ★
                  </span>
                  {LP_SUPPORT.eventNote.place}
                </span>
              </div>
            </div>

            {/* 2026-11-22 t iku指示: 費用の直後に置く唯一のCTA（セクションは増やさない） */}
            <div className="tlp-support-cta">
              <h3 className="tlp-support-cta-heading">{LP_SUPPORT.ctaHeading}</h3>
              <p className="tlp-support-cta-body">{LP_SUPPORT.ctaBody}</p>
              <div className="tlp-support-cta-buttons">
                <div className="tlp-support-cta-item">
                  <a
                    className="tlp-btn tlp-btn-primary tlp-btn-lg"
                    href={CONSULT_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={trackCta('support')}
                  >
                    {LP_SUPPORT.ctaConsult}
                  </a>
                  <span className="tlp-cta-note">{LP_SUPPORT.ctaConsultNote}</span>
                </div>
                <div className="tlp-support-cta-item">
                  <a
                    className="tlp-btn tlp-btn-outline tlp-btn-lg"
                    href={LP_SUPPORT.ctaSeminarHref}
                    onClick={trackCta('seminar')}
                  >
                    {LP_SUPPORT.ctaSeminar}
                  </a>
                  <span className="tlp-cta-note">{LP_SUPPORT.ctaSeminarNote}</span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ===== FAQ（2026-12-04 t iku指示・12問） =====
            申込直前の不安解消なので、支援内容・費用のあと・最終CTA／相談フォームの直前に置く。
            回答は src/lib/top-faq.ts、金額は site-fees.ts の calcPayout() から作る。
            JSなしでも開ける <details>/<summary>（1問目だけ初期表示で開く）。
            summary の content model は「フレーズ」か「見出し要素1つ」なので、h3 を1つだけ入れる
            （Q バッジは h3 の中の span。＋／−は summary の疑似要素で描く）。 */}
        <section className="tlp-faq" id="faq" aria-label={TOP_FAQ.heading}>
          <div className="tlp-inner">
            <p className="tlp-eyebrow">{LP_SECTION_LABELS.faq}</p>
            <h2 className="tlp-h2">{TOP_FAQ.heading}</h2>
            <p className="tlp-faq-lead">{TOP_FAQ.lead}</p>
            <div className="tlp-faq-list">
              {TOP_FAQ.items.map((item, i) => (
                <details className="tlp-faq-item" key={item.q} open={i === 0}>
                  <summary className="tlp-faq-q">
                    <h3 className="tlp-faq-q-text">
                      <span className="tlp-faq-q-badge" aria-hidden="true">
                        Q
                      </span>
                      <span className="tlp-faq-q-label">{item.q}</span>
                    </h3>
                  </summary>
                  <div className="tlp-faq-a">
                    {/* 金額は「20万円」の途中で折り返さない（スマホ390pxで数字と単位が割れるのを防ぐ） */}
                    <p>{withNowrapAmounts(item.a)}</p>
                  </div>
                </details>
              ))}
            </div>
            <div className="tlp-faq-cta">
              <p className="tlp-faq-cta-heading">{TOP_FAQ.noteHeading}</p>
              <p className="tlp-faq-cta-sub">{TOP_FAQ.note}</p>
              <a
                className="tlp-btn tlp-btn-primary tlp-btn-lg"
                href={TOP_FAQ.ctaHref}
                target="_blank"
                rel="noopener noreferrer"
                onClick={trackCta('faq')}
              >
                {TOP_FAQ.cta}
              </a>
              <span className="tlp-cta-note">{TOP_FAQ.ctaNote}</span>
            </div>
          </div>
        </section>

        {/* ===== ブランド価値（2026-12-04 t iku指示・優先順位8） =====
            ブランドメッセージ＋5つの価値＋締めの一文。FAQ（不安解消）と最終CTA（行動）の間で、
            「なぜやるのか」を渡してからCTAに入る宣言ブロック。
            🔴 事業成長モデル（STEP1〜4）はページ前半の .tlp-steps が担う。
               同じ図解を二重に置かないため、このセクションには図解を置かない（2026-12-04 指示）。
            文言は top-lp-content.ts の LP_BRAND に集約。 */}
        <section className="tlp-brand" id="brand" aria-label="KAMOファンディングのブランドメッセージ">
          <div className="tlp-inner">
            <p className="tlp-eyebrow">{LP_SECTION_LABELS.brand}</p>
            <h2 className="tlp-h2 tlp-brand-message">
              {LP_BRAND.messageLines.map((line) => (
                <span className="tlp-brand-message-line" key={line}>
                  {line}
                </span>
              ))}
            </h2>
            <h3 className="tlp-brand-values-title">{LP_BRAND.valuesHeading}</h3>
            <ul className="tlp-brand-values">
              {LP_BRAND.values.map((value, i) => (
                <li className="tlp-brand-value" key={value}>
                  <span className="tlp-brand-value-no" aria-hidden="true">
                    {String(i + 1).padStart(2, '0')}
                  </span>
                  <span className="tlp-brand-value-label">{value}</span>
                </li>
              ))}
            </ul>
            <p className="tlp-brand-closing">
              {LP_BRAND.closingLines.map((line) => (
                <span className="tlp-brand-closing-line" key={line}>
                  {line}
                </span>
              ))}
            </p>
          </div>
        </section>

        {/* ===== Z5 最終CTA ===== */}
        <section className="tlp-final">
          <div className="tlp-inner">
            <p className="tlp-eyebrow tlp-eyebrow-onDark">{LP_SECTION_LABELS.final}</p>
            <a
              className="tlp-btn tlp-btn-primary tlp-btn-lg"
              href={CONSULT_URL}
              target="_blank"
              rel="noopener noreferrer"
              onClick={trackCta('trust')}
            >
              {LP_FINAL.cta}
            </a>
            <p className="tlp-final-note">{FINAL_NOTE}</p>
          </div>
        </section>

        {/* ===== 相談フォーム（§10） ===== */}
        <section className="tlp-form-section" id="consult" ref={formRef}>
          <div className="tlp-inner">
            <p className="tlp-eyebrow">{LP_SECTION_LABELS.form}</p>
            <h2 className="tlp-h2">{LP_FORM.heading}</h2>
            <p className="tlp-form-lead">{LP_FORM.lead}</p>

            {status === 'done' ? (
              <div className="tlp-form-done" role="status">
                <h3 className="tlp-h3">{LP_FORM.doneHeading}</h3>
                <p className="tlp-body">{LP_FORM.doneBody}</p>
              </div>
            ) : (
              <form className="tlp-form" onSubmit={onSubmit} noValidate>
                {errors.length > 0 ? (
                  <div className="tlp-form-errors" role="alert">
                    <ul>
                      {errors.map((message) => (
                        <li key={message}>{message}</li>
                      ))}
                    </ul>
                  </div>
                ) : null}

                <div className="tlp-field">
                  <label className="tlp-label" htmlFor="consult-name">
                    氏名<span className="tlp-required">必須</span>
                  </label>
                  <input
                    id="consult-name"
                    className="tlp-input"
                    type="text"
                    name="name"
                    autoComplete="name"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    onFocus={onFormStart}
                  />
                </div>

                <div className="tlp-field">
                  <label className="tlp-label" htmlFor="consult-email">
                    メールアドレス<span className="tlp-required">必須</span>
                  </label>
                  <input
                    id="consult-email"
                    className="tlp-input"
                    type="email"
                    name="email"
                    autoComplete="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    onFocus={onFormStart}
                  />
                </div>

                <div className="tlp-field">
                  <label className="tlp-label" htmlFor="consult-phone">
                    電話番号
                  </label>
                  <input
                    id="consult-phone"
                    className="tlp-input"
                    type="tel"
                    name="phone"
                    autoComplete="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    onFocus={onFormStart}
                  />
                </div>

                <fieldset className="tlp-field tlp-fieldset">
                  <legend className="tlp-label">
                    相談区分<span className="tlp-required">必須</span>
                  </legend>
                  <div className="tlp-radios">
                    {CONSULT_CATEGORIES.map((option) => (
                      <label key={option} className="tlp-radio">
                        <input
                          type="radio"
                          name="category"
                          value={option}
                          checked={category === option}
                          onChange={() => setCategory(option)}
                          onFocus={onFormStart}
                        />
                        <span>{option}</span>
                      </label>
                    ))}
                  </div>
                </fieldset>

                <div className="tlp-field">
                  <label className="tlp-label" htmlFor="consult-summary">
                    挑戦・相談の概要<span className="tlp-required">必須</span>
                  </label>
                  <textarea
                    id="consult-summary"
                    className="tlp-input tlp-textarea"
                    name="summary"
                    rows={6}
                    maxLength={CONSULT_SUMMARY_MAX}
                    required
                    value={summary}
                    onChange={(e) => setSummary(e.target.value)}
                    onFocus={onFormStart}
                  />
                  <p className="tlp-counter">
                    {summary.length} / {CONSULT_SUMMARY_MAX}文字
                  </p>
                </div>

                <label className="tlp-consent">
                  <input
                    type="checkbox"
                    checked={agree}
                    onChange={(e) => setAgree(e.target.checked)}
                    onFocus={onFormStart}
                  />
                  <span>
                    <a href="/privacy" target="_blank" rel="noopener noreferrer">
                      プライバシーポリシー
                    </a>
                    に同意します
                  </span>
                </label>

                <button className="tlp-btn tlp-btn-primary tlp-submit" type="submit" disabled={submitting}>
                  {submitting ? LP_FORM.submitting : LP_FORM.submit}
                </button>
              </form>
            )}
          </div>
        </section>

        {/* ===== Z7 その他の事業（4つの入り口・2026-12-04 心理導線の並べ替えで末尾へ） =====
            ②紹介パートナー・③アドバイザー・④EXPO は、メインの無料診断とは別ターゲット。
            削除せず、独立した導線としてページ末尾に整理する。
            🔴 id="hub" は移設後も同じidで残す（アンカー・外部リンクを壊さない）。 */}
        <section className="tlp-hub" id="hub">
          <div className="tlp-inner">
            <div className="tlp-hub-lead">
              <p className="tlp-eyebrow">{LP_SECTION_LABELS.hub}</p>
              <p className="tlp-empathy-lead">{LP_EMPATHY.lead}</p>
            </div>
            <h2 className="tlp-sr-only">4つの入り口</h2>
            <div className="tlp-cards">
              {LP_CARDS.map((card) => (
                <a
                  key={card.id}
                  className={`tlp-card tlp-card-${card.id}`}
                  href={card.href}
                  onClick={onCardClick(card)}
                  // 外部サイト（④スタートアップEXPO）は別タブで開く
                  {...(card.href.startsWith('http')
                    ? { target: '_blank', rel: 'noopener noreferrer' }
                    : {})}
                  data-entrance={card.id}
                >
                  <span className="tlp-card-media">
                    <img
                      className="tlp-card-img"
                      src={card.image}
                      alt=""
                      width={card.id === 4 ? 1376 : 1672}
                      height={card.id === 4 ? 768 : 941}
                      loading="lazy"
                    />
                  </span>
                  <span className="tlp-card-body">
                    <span className="tlp-card-badge">{card.badge}</span>
                    <span className="tlp-card-title">{card.heading}</span>
                    <span className="tlp-card-text">{card.body}</span>
                    <span className="tlp-card-cta">{card.cta}</span>
                    <span className="tlp-card-note">{card.note}</span>
                    {card.footnote ? <span className="tlp-card-footnote">{card.footnote}</span> : null}
                  </span>
                </a>
              ))}
            </div>
          </div>
        </section>

        {/* ===== 挑戦者サポートメンター一覧（2026-12-03 t iku承認モックアップ） =====
            4つの入り口（③アドバイザー・④EXPO）のすぐ下に置く紺の帯。
            ヘッダーにはメンターのリンクを追加しない（t iku明示）。 */}
        <MentorsSection />

      </main>

      <footer className="tlp-footer">
        <div className="tlp-footer-inner">
          <p className="tlp-footer-copy">&copy; 2026 KAMO FUNDING. 共犯者を集め、夢を叶える場所。</p>
          <a href="/admin" className="tlp-admin-link">
            管理画面
          </a>
          <LegalFooter />
        </div>
      </footer>

      {/* ===== Z6 追従CTA ===== */}
      {showFollow ? (
        <div className="tlp-follow">
          <a
            className="tlp-follow-link"
            href={CONSULT_URL}
            target="_blank"
            rel="noopener noreferrer"
            onClick={trackCta('follow')}
          >
            <span className="tlp-follow-pc">{LP_FOLLOW.pc}</span>
            <span className="tlp-follow-sp">{LP_FOLLOW.sp}</span>
          </a>
        </div>
      ) : null}
    </div>
  );
}
