/**
 * 計測の薄いヘルパー（§11）。
 *
 * 🔴 方針：**計測で画面を壊さない**。
 *   GA4 はまだ導入していない（NEXT_PUBLIC_GA_ID 未設定）。IDが無い状態でも
 *   track() は window.dataLayer に貯めるだけで、例外もネットワーク要求も出さない。
 *   IDが入れば initAnalytics() が gtag を読み込み、同じ dataLayer 経由で送られる。
 *
 * イベント（§11）:
 *   cta_click    { position: 'fv' | 'reasons' | 'cases' | 'support' | 'seminar' | 'trust' | 'steps' | 'hub' | 'follow' | 'form' }（/）
 *   cta_click    { position: 'case' | 'middle' | 'footer' }（/success）
 *   cta_click    { position: 'consult' | 'schedule' }（/seminar-info・/lp）
 *   case_select  { slug }（/success の事例一覧カード）
 *   success_case_click { case_id }（トップの成功事例カード。事例IDのみ・2026-12-04）
 *   success_filter { category }（トップの成功事例カテゴリー絞り込み・2026-12-04）
 *   form_start   { entrance }（/）／{ form: 'seminar-info' | 'lp' }
 *   form_submit  { entrance }（/）／{ form: 'seminar-info' | 'lp' | 'consult' }
 *   scroll_depth { percent: 25 | 50 | 75 | 100 }
 *   real_seminar_banner_click { position: 'fv' }（/ のFV・リアルセミナー告知バナー）
 *
 * /consult（2026-12-04 追加。改修前後の完了率を測るための3点セット）:
 *   consult_form_view   { form: 'consult' } … フォーム到達（分母）
 *   consult_form_start  { form: 'consult' } … 入力開始（最初の欄に触れた）
 *   consult_form_submit { form: 'consult' } … 送信完了
 *   booking_click       { form: 'consult', source: 'iframe' | 'link' }
 *                        … 予約カレンダーを開いた（iframeへフォーカス／リンクを押した）
 *   booking_confirmed   { form: 'consult' } … 完了画面で「予約しました」を押した
 *
 * 🔴 予約の**正はDB（Googleカレンダーの実予約）**。上の2つはサイト側の補助指標で、
 *    「予約しました」を押しただけで実際の予約が入っていないこともある。
 *    実際の予約は管理画面「相談」タブの「予約確定（カレンダー）」で数える。
 *    （2026-12-04: 同日に追加していた consult_booked は booking_confirmed に一本化した。
 *      同じ操作で2つ送ると二重計上になるため、consult_booked は送らない）
 *   ※ form_submit { form: 'consult' } は2026-11-30から継続。改修前後で同じ名前なので、
 *     「form_submit ÷ ページ表示」の比較にも使える。
 *
 * 🔴 入力値（氏名・メール・電話・本文）はイベントに載せない。
 */

export type TrackParams = Record<string, string | number | boolean | undefined | null>;

/** cta_click の位置（§11 position） */
export type CtaPosition =
  | 'fv'
  // 2026-12-04: トップ「選ばれる5つの理由」の末尾CTA
  | 'reasons'
  // 2026-12-04: トップ成功事例セクションの「成功事例を見る」（/success へ）
  | 'success'
  | 'cases'
  | 'support'
  | 'seminar'
  | 'trust'
  | 'steps'
  | 'hub'
  | 'footer'
  | 'follow'
  | 'form'
  // 2026-12-04: トップFAQセクション下の「無料診断を申し込む」
  | 'faq'
  // /success
  | 'case'
  | 'middle'
  // /seminar-info・/lp
  | 'consult'
  | 'schedule';

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
  }
}

/**
 * イベントを送る。dataLayer への push と gtag の両方を行うが、
 * どちらも無い（GA4未導入）環境では何も起きない。
 */
/** gtag.js 本体が読み込まれているか（自前の受け皿関数だけでは true にしない） */
function gaLoaded(): boolean {
  return typeof document !== 'undefined' && !!document.querySelector('script[data-ga4]');
}

export function track(event: string, params: TrackParams = {}): void {
  if (typeof window === 'undefined') return;
  try {
    const w = window;
    w.dataLayer = w.dataLayer || [];
    /**
     * 🔴 1イベントにつき dataLayer へ入れるのは**1件だけ**にする。
     *    gtag 経由（読み込み前は自前の受け皿が arguments を積む）と
     *    オブジェクトpush を両方やると、GA4導入後に同じイベントが二重計上される。
     *    GA4本体が入っていれば gtag、入っていなければオブジェクトpush。
     */
    if (gaLoaded() && typeof w.gtag === 'function') {
      w.gtag('event', event, params);
      return;
    }
    w.dataLayer.push({ event, ...params });
  } catch {
    // 計測の失敗は無視する（送信やスクロールを止めない）
  }
}

/**
 * GA4 の初期化。NEXT_PUBLIC_GA_ID がある時だけ gtag.js を読み込む。
 * 無い場合は dataLayer と gtag の受け皿だけ用意して終わる（エラーにしない）。
 */
export function initAnalytics(gaId?: string): void {
  if (typeof window === 'undefined') return;
  try {
    const w = window;
    w.dataLayer = w.dataLayer || [];
    if (typeof w.gtag !== 'function') {
      // 公式スニペットと同じく、読み込み前の呼び出しを dataLayer に積む
      /**
       * 🔴 公式スニペットと同じく **arguments オブジェクト**を積む。
       *    配列を積むと gtag.js が処理しないことがある（2026-11-22: GA4に
       *    データが届かない原因がこれだった）。
       */
      w.gtag = function gtag() {
        // eslint-disable-next-line prefer-rest-params
        w.dataLayer!.push(arguments as unknown as unknown[]);
      };
    }

    const id = (gaId ?? '').trim();
    if (!id) return;
    if (document.querySelector(`script[data-ga4="${id}"]`)) return;

    const script = document.createElement('script');
    script.async = true;
    script.dataset.ga4 = id;
    script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(id)}`;
    document.head.appendChild(script);

    w.gtag('js', new Date());
    w.gtag('config', id);
  } catch {
    // GA4 が読めなくてもページは動かす
  }
}
