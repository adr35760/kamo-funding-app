'use client';

import { useEffect, useState } from 'react';
import '@/styles/site-header.css';
import { nextInfoSessionLabel } from '@/lib/info-sessions';

interface NavItem { href: string; label: string; frame?: 'red'; wideOnly?: boolean }

/**
 * ナビの並び（2026-12-01 t iku指示で再構成）。
 *   左から: 事業資金づくり診断（主CTA）→ 成功事例 → 掲載申し込み → AIツール（赤枠）→ パートナー系
 * 🔴 旧「事業資金づくり診断」テキストリンクと「掲載説明会」バナー（次回日付）は指示の並びに無いため外した。
 */
const NAV_ITEMS: NavItem[] = [
  { href: '/ai-tool', label: 'AIツール', frame: 'red' },
  // 2026-12-02 t iku指示: 料金・サポートプラン（/menu）をヘッダーにも出す
  { href: '/menu', label: '料金メニュー', wideOnly: true },
  { href: '/partner-session-announce', label: 'パートナーシップ' },
  { href: '/partners', label: 'パートナー登録' },
  { href: '/supporters', label: 'サポーター登録' },
];

const DEFAULT_CTA: SiteHeaderLink = { href: '/lp', label: '日程を確認する' };

/**
 * 主CTA（日程を確認する）の**右横**に置くボタン（t iku 指定 2026-09-17）。
 * 掲載申込フォームへの導線。全ページのヘッダーに出る。
 */
const APPLY_CTA: SiteHeaderLink = {
  href: '/apply-listing',
  label: '掲載申し込みをする',
  shortLabel: '掲載申し込み',
};

/**
 * 主CTA（日程を確認する）の左横に置く副ボタン。
 * 位置や文言の変更はこの定数と SECONDARY_IN_DRAWER_ONLY だけで完結する。
 */
const SECONDARY_CTA: SiteHeaderLink = {
  href: '/success',
  label: '成功事例を見る →',
  // ナビを1段に保つため、狭い幅（1024〜1279）では短い文言に切り替える（2026-12-03）
  shortLabel: '成功事例',
};
/**
 * true にすると、狭い画面（1023px以下）では副ボタンをヘッダーに出さず
 * ドロワーの先頭に入れる。390pxで主CTAと並べると窮屈なため既定で有効。
 */
const SECONDARY_IN_DRAWER_ONLY = true;

export interface SiteHeaderLink {
  href: string;
  label: string;
  /** 狭い幅（1024〜1279）でナビを1段に保つための短い文言（任意） */
  shortLabel?: string;
  /** 外部サイト（カレンダー予約ページ等）へ飛ばす場合に true。新しいタブで開く */
  external?: boolean;
}

interface SiteHeaderProps {
  /** 現在のページのパス。該当ナビ項目を強調する（任意） */
  current?: string;
  /**
   * ページ固有のCTA。指定すると既定の「日程を確認する」を差し替える。
   * 例: { href: '#apply', label: '今すぐ申し込む' }
   */
  cta?: SiteHeaderLink;
  /**
   * ページ内アンカー等の追加リンク（LPの「説明会とは」「4本柱」など）。
   * PCではサイトナビの前に、スマホではドロワー上部に表示する。
   */
  pageLinks?: SiteHeaderLink[];
}

/**
 * 全ページ共通のヘッダー。
 * 各ページで個別実装せず、このコンポーネントを使う。
 *
 * - 1024px以上: リンクを横並びで表示（トップは1024〜1279を1段に詰める＝top-lp.css）
 * - 1023px以下: ハンバーガーメニューに格納（全項目にアクセス可能）／CTAは常時表示
 */
export default function SiteHeader({ current, cta, pageLinks }: SiteHeaderProps) {
  const [open, setOpen] = useState(false);
  // 掲載説明会バナーの「次回◯◯」。SSRとクライアントでズレないようマウント後に計算する
  const [nextSession, setNextSession] = useState<string | null>(null);
  useEffect(() => {
    setNextSession(nextInfoSessionLabel());
  }, []);
  const actionCta = cta ?? DEFAULT_CTA;
  const extras = pageLinks ?? [];

  return (
    <>
      <header className="site-header">
        <div className="site-header-inner">
          <a href="/" className="site-header-logo-link">
            <img src="/kamo-logo-main.jpg" alt="KAMOファンディング" className="site-header-logo" />
          </a>

          {/* PC: 横並びナビ */}
          <nav className="site-header-nav">
            {extras.map(item => (
              <a key={item.href} href={item.href} className="is-page-link">{item.label}</a>
            ))}
            {/* 2026-12-01 t iku指示: 主CTA（青）を左端に置き、そのあとに各導線を並べる */}
            <a
              href={actionCta.href}
              className="site-header-cta"
              {...(actionCta.external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
            >{actionCta.label}</a>
            {/* 2026-12-01 t iku指示: 「事業資金づくり診断の横にあった掲載説明会」を復活 */}
            <a href="/seminar-info#schedule" className="is-banner">
              <span className="is-banner-label">掲載説明会</span>
              {nextSession && <span className="is-banner-date">次回 {nextSession}</span>}
            </a>
            <a href={SECONDARY_CTA.href} className="site-header-cta-secondary">
              {SECONDARY_CTA.shortLabel ? (
                <>
                  <span className="nav-label-full">{SECONDARY_CTA.label}</span>
                  <span className="nav-label-short">{SECONDARY_CTA.shortLabel}</span>
                </>
              ) : SECONDARY_CTA.label}
            </a>
            <a href={APPLY_CTA.href} className="site-header-cta-apply">
              {APPLY_CTA.shortLabel ? (
                <>
                  <span className="nav-label-full">{APPLY_CTA.label}</span>
                  <span className="nav-label-short">{APPLY_CTA.shortLabel}</span>
                </>
              ) : APPLY_CTA.label}
            </a>
            {NAV_ITEMS.map(item => (
              <a
                key={item.href}
                href={item.href}
                className={[
                  current === item.href ? 'is-current' : '',
                  item.frame === 'red' ? 'is-frame-red' : '',
                  item.wideOnly ? 'is-wide-only' : '',
                ].filter(Boolean).join(' ') || undefined}
              >
                {item.label}
              </a>
            ))}
          </nav>

          {/* スマホ: CTAは常時表示し、その他はハンバーガーへ */}
          <div className="site-header-mobile">
            <a
              href={actionCta.href}
              className="site-header-cta"
              {...(actionCta.external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
            >{actionCta.label}</a>
            <button
              type="button"
              className="site-header-toggle"
              aria-label={open ? 'メニューを閉じる' : 'メニューを開く'}
              aria-expanded={open}
              onClick={() => setOpen(v => !v)}
            >
              <span className={`site-header-bars${open ? ' is-open' : ''}`} aria-hidden="true">
                <span /><span /><span />
              </span>
            </button>
          </div>
        </div>

        {/* スマホ用ドロワー */}
        {open && (
          <nav className="site-header-drawer">
            {/* 2026-12-01 t iku指示: PCと同じ並び（診断→成功事例→掲載申し込み→AIツール→パートナー系） */}
            <a
              href={actionCta.href}
              className="site-header-drawer-cta"
              onClick={() => setOpen(false)}
              {...(actionCta.external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
            >
              {actionCta.label}
            </a>
            <a
              href="/seminar-info#schedule"
              className="is-banner"
              onClick={() => setOpen(false)}
            >
              <span className="is-banner-label">掲載説明会</span>
              {nextSession && <span className="is-banner-date">次回 {nextSession}</span>}
            </a>
            {SECONDARY_IN_DRAWER_ONLY && (
              <a
                href={SECONDARY_CTA.href}
                className="site-header-drawer-secondary"
                onClick={() => setOpen(false)}
              >
                {SECONDARY_CTA.label}
              </a>
            )}
            <a
              href={APPLY_CTA.href}
              className="site-header-drawer-apply"
              onClick={() => setOpen(false)}
            >
              {APPLY_CTA.label}
            </a>
            {extras.map(item => (
              <a key={item.href} href={item.href} className="is-page-link" onClick={() => setOpen(false)}>
                {item.label}
              </a>
            ))}
            {NAV_ITEMS.map(item => (
              <a
                key={item.href}
                href={item.href}
                className={[
                  current === item.href ? 'is-current' : '',
                  item.frame === 'red' ? 'is-frame-red' : '',
                  item.wideOnly ? 'is-wide-only' : '',
                ].filter(Boolean).join(' ') || undefined}
                onClick={() => setOpen(false)}
              >
                {item.label}
              </a>
            ))}
          </nav>
        )}
      </header>
      <div className="site-header-spacer" />
      {open && <div className="site-header-overlay" onClick={() => setOpen(false)} />}
    </>
  );
}
