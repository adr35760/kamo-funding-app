'use client';

import { useEffect, useRef, useState } from 'react';
import '@/styles/supporter-register.css';
import '@/styles/listing-apply.css';
import '@/styles/consult.css';
import SiteHeader from '@/components/SiteHeader';
import LegalFooter from '@/components/LegalFooter';
import ConsultDiagnosisSections from '@/components/ConsultDiagnosisSections';
import {
  CONSULT_CALENDAR_URL,
  CONSULT_CALENDAR_EMBED_URL,
  CONSULT_MINUTES,
} from '@/lib/seminar-info-content';
import { trackMetaEvent } from '@/lib/meta-pixel';
import { track } from '@/lib/analytics';
import {
  CONSULT_AGE_MAX,
  CONSULT_AGE_MIN,
  CONSULT_AMOUNT_MAX,
  CONSULT_DEFAULT_STATUS,
  CONSULT_GENDERS,
  CONSULT_IDEA_CATEGORIES,
  CONSULT_IDEA_MAX,
  CONSULT_OTHER_MAX,
  CONSULT_PAID_STATUS,
  validateConsultBooking,
} from '@/lib/consult-booking-shared';

/**
 * 無料個別診断45分の予約前アンケート。
 *
 * 2026-12-04 t iku指示「申し込みの心理的ハードルを下げる」:
 *   必須は お名前・メールアドレス・カテゴリー の3つだけ。
 *   企画／希望金額／その他の相談事項／年齢／性別は任意（未入力のまま送信できる）。
 *
 * 🔴 このフォームを送信するまで、予約カレンダーのURLは画面に出さない
 *    （2026-11-24 t iku指示: アンケート未入力では予約できないようにする）。
 *    カレンダーURLは送信中・送信後の状態でのみ表示する。
 *
 * 🔴 検証は共有モジュール（validateConsultBooking）を使う。
 *    サーバー（/api/consult-booking）も同じ関数で検証している。
 *
 * 計測（GA4・PIIは送らない）:
 *   consult_form_view   … フォーム到達（ページ表示）
 *   consult_form_start  … 入力開始（最初の欄に触れたとき1回）
 *   consult_form_submit … 送信完了
 *   form_submit         … 従来からの申込イベント（比較用に継続）
 *   booking_click       … 予約カレンダーを開いた（iframeへフォーカス／リンクを押した）
 *   booking_confirmed   … 完了画面で「予約しました」を押した
 *   🔴 予約の正はDB（カレンダーの実予約）。上の2つは補助指標。
 *      同じ操作を2つ送らないよう、consult_booked は booking_confirmed に一本化した。
 */
export default function ConsultForm() {
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [ideaLength, setIdeaLength] = useState(0);
  /** 送信時の状況。実施中は予約カレンダーを出さない（無料診断の対象外） */
  const [submittedStatus, setSubmittedStatus] = useState('');
  /** 保存できた申し込みのid（「予約しました」を記録するのに使う） */
  const [bookingId, setBookingId] = useState<string | null>(null);
  /** 完了画面で「予約しました」が押されたか */
  const [booked, setBooked] = useState(false);
  const [markingBooked, setMarkingBooked] = useState(false);

  /** 入力開始の計測は1回だけ送る */
  const startedRef = useRef(false);
  const formRef = useRef<HTMLFormElement | null>(null);
  /** 予約カレンダーの iframe（フォーカス＝クリックの検知に使う） */
  const calendarRef = useRef<HTMLIFrameElement | null>(null);
  /** booking_click も1回だけ送る */
  const bookingClickSentRef = useRef(false);

  /** フォーム到達（=離脱率の分母）。マウント時に1回だけ */
  useEffect(() => {
    track('consult_form_view', { form: 'consult' });
  }, []);

  /** 最初の欄に触れたら1回だけ「入力開始」を送る */
  const handleFormStart = () => {
    if (startedRef.current) return;
    startedRef.current = true;
    track('consult_form_start', { form: 'consult' });
  };

  /**
   * 予約カレンダーを開いた計測（booking_click）。
   * 補助指標。**予約が入ったかはDB（カレンダー）が正**。
   */
  const trackBookingClick = (source: 'iframe' | 'link') => {
    if (bookingClickSentRef.current) return;
    bookingClickSentRef.current = true;
    track('booking_click', { form: 'consult', source });
  };

  /**
   * iframe の中をクリックすると、親ウィンドウが blur し、
   * document.activeElement が iframe になる。それで「開いた」と判断する
   * （クロスオリジンのiframeの中身は触れないため）。
   */
  useEffect(() => {
    if (!submitted || submittedStatus === CONSULT_PAID_STATUS) return;
    const onBlur = () => {
      if (typeof document !== 'undefined' && document.activeElement === calendarRef.current) {
        trackBookingClick('iframe');
      }
    };
    window.addEventListener('blur', onBlur);
    return () => window.removeEventListener('blur', onBlur);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [submitted, submittedStatus]);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (submitting) return;

    const fd = new FormData(e.currentTarget);
    const get = (k: string) => String(fd.get(k) ?? '').trim();
    const payload = {
      name: get('name'),
      email: get('email'),
      category: get('category'),
      // 任意項目（未入力は空文字のまま送る）
      idea: get('idea'),
      amount: get('amount'),
      other: get('other'),
      gender: get('gender'),
      age: get('age'),
      status: CONSULT_DEFAULT_STATUS,
      agree: fd.get('agree') === 'on',
      source: 'consult',
    };

    const checked = validateConsultBooking(payload);
    if (!checked.ok) {
      setErrors(checked.errors);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    setSubmitting(true);
    setErrors([]);
    try {
      const res = await fetch('/api/consult-booking', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        errors?: string[];
        id?: string | null;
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
      setSubmittedStatus(payload.status);
      setBookingId(data.id ?? null);
      setSubmitted(true);
      /**
       * 🔴 Metaピクセルの Lead（2026-11-26 t iku指示）。
       *    - 送信成功（res.ok かつ data.ok）の後、完了表示に切り替えた直後に1回だけ撃つ
       *    - ボタンクリック時・入力エラー・通信エラー・res.ok でない場合は撃たない
       *    - 同一ページ内の完了表示なので遷移先は無い
       */
      trackMetaEvent('Lead');
      /**
       * GA4 側の申込計測。
       *   - form_submit … 2026-11-30 から継続している既存イベント（改修前後で同じ名前）
       *   - consult_form_submit … 2026-12-04 追加。consult_form_view と対で完了率を出す
       *   入力値（氏名・メール・本文）は載せない。
       */
      track('form_submit', { form: 'consult' });
      track('consult_form_submit', { form: 'consult' });
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch {
      setErrors(['通信エラーで送信できませんでした。電波の良い場所でもう一度お試しください']);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } finally {
      setSubmitting(false);
    }
  };

  /**
   * 2026-12-01 t iku依頼「日程を入れないと画面が閉じない工夫」。
   * 送信後、「予約しました」を押すまでは、タブを閉じる／戻る操作に
   * ブラウザ標準の確認ダイアログを挟む（消えた申込を減らす）。
   * 🔴 有償案内の分岐はカレンダーを出さないので対象外。
   */
  useEffect(() => {
    if (!submitted || booked || submittedStatus === CONSULT_PAID_STATUS) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [submitted, booked, submittedStatus]);

  /** 完了画面の「予約しました」。押された時刻をDBに記録し、離脱の確認を解除する */
  const handleBooked = async () => {
    if (markingBooked) return;
    setMarkingBooked(true);
    try {
      if (bookingId) {
        await fetch('/api/consult-booking/booked', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: bookingId }),
        });
      }
    } catch {
      // 記録できなくても、申込者の完了操作は止めない
    } finally {
      setMarkingBooked(false);
      setBooked(true);
      // 補助指標（予約の正はDB＝カレンダー）。consult_booked とは二重計上しない
      track('booking_confirmed', { form: 'consult' });
    }
  };

  return (
    <div className="listing-apply consult-page">
      <SiteHeader cta={submitted ? undefined : { href: '#apply', label: '入力へ進む' }} />

      <section className="hero">
        <div className="container">
          <div className="hero-badge">
            クラウドファンディング無料個別相談（{CONSULT_MINUTES}分・オンライン）
          </div>
          <h1>
            あなたの企画で、どんな可能性があるか
            <br className="consult-hero-break" />
            一緒に考えませんか？
          </h1>
          <p>
            まだアイデア段階でも大丈夫です。
            <br />
            クラウドファンディングが初めての方も、お気軽にご相談ください。
          </p>
        </div>
      </section>

      {/* ===== 2026-12-07 t iku指示: /seminar-info 上部（②分かること／④実績／⑤流れ）を
             ここへ移動。フォームの直前・見出しの直後に置く。
             予約CTAは同じページのフォーム（#apply）へ移す（外部遷移にしない）。 ===== */}
      <ConsultDiagnosisSections ctaHref="#apply" />

      <section className="form-section" id="apply">
        <div className="container">
          <div className={`form-card${submitted ? ' consult-card-wide' : ''}`}>
            {submitted ? (
              <div className="success-state">
                <div className="check"></div>
                <h3>お申し込みを受け付けました</h3>
                {submittedStatus === CONSULT_PAID_STATUS ? (
                  <>
                    <p>
                      ありがとうございます。実施中の方は有償のご相談となるため、
                      <br />
                      無料診断の予約カレンダーはご案内しておりません。
                    </p>
                    <p>
                      担当者より、ご相談の内容と費用をご連絡します。
                      <br />
                      同じご案内を、ご入力のメールアドレスにもお送りしました。
                    </p>
                  </>
                ) : (
                  <>
                    <p>
                      ありがとうございます。つづいて、ご希望の日時をお選びください。
                      <br />
                      同じご案内を、ご入力のメールアドレスにもお送りしました。
                    </p>
                    <p className="consult-calendar-lead">
                      下のカレンダーから、ご希望の日時をお選びください。
                    </p>
                    {/* 2026-12-01 t iku依頼: 別タブに飛ばさず、この画面で日時まで選べるようにする */}
                    <div className="consult-calendar-embed">
                      <iframe
                        ref={calendarRef}
                        src={CONSULT_CALENDAR_EMBED_URL}
                        title="予約カレンダー（無料個別相談）"
                        loading="lazy"
                      />
                    </div>
                    <p className="consult-calendar-note">
                      カレンダーが表示されない場合は
                      <a
                        href={CONSULT_CALENDAR_URL}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => trackBookingClick('link')}
                      >
                        こちらのリンク
                      </a>
                      からお進みください。
                    </p>
                    {booked ? (
                      <p className="consult-booked-done" role="status">
                        ご予約ありがとうございました。当日のご案内をメールでお送りします。
                      </p>
                    ) : (
                      <div className="consult-booked-block">
                        <p className="consult-booked-hint">
                          日時を選び終えたら、下のボタンを押してください。
                        </p>
                        <button
                          type="button"
                          className="consult-booked-btn"
                          onClick={handleBooked}
                          disabled={markingBooked}
                        >
                          {markingBooked ? '送信中…' : '日時を選んで予約しました'}
                        </button>
                      </div>
                    )}
                  </>
                )}
              </div>
            ) : (
              <>
                {/* 2026-12-01 t iku指示: 予約前アンケートの上にリアルセミナー告知バナー。
                    🔴 文言は指示どおりの3行をそのまま使う（表記は変えない）。 */}
                <a
                  className="consult-real-banner"
                  href="/real-seminar"
                  onClick={() => track('real_seminar_banner_click', { position: 'consult' })}
                >
                  <span className="consult-real-banner-line1">
                    ちょっと日程確認を！鴨頭特別参加会のお知らせ！
                  </span>
                  <span className="consult-real-banner-line2">このページが出た方！特別にご案内！</span>
                  <span className="consult-real-banner-line3">★参加枠先着順です！★</span>
                </a>
                <h2>
                  無料診断の<span className="gold">お申し込み</span>
                </h2>
                {/* 2026-12-02 t iku指示: 「実施中」の横に「実施中の方はこちら！」バナー */}
                <div className="consult-notice-row">
                  <p className="consult-notice">
                    無料診断はこれから挑戦したい方のみです！
                    <br />
                    「実施中の方は有償です」
                  </p>
                  <a className="consult-active-banner" href="/menu">
                    実施中の方はこちら！
                    <span className="consult-active-banner-arrow" aria-hidden="true">
                      →
                    </span>
                  </a>
                </div>
                <p className="form-sub">
                  必須は<span className="consult-required-count">3つだけ</span>です。所要時間は約1分です。
                </p>

                {errors.length > 0 && (
                  <div className="apply-error" role="alert">
                    {errors.map((msg) => (
                      <p key={msg}>{msg}</p>
                    ))}
                  </div>
                )}

                <form
                  ref={formRef}
                  onSubmit={handleSubmit}
                  onFocus={handleFormStart}
                  onChange={handleFormStart}
                  noValidate
                >
                  <div className="form-group">
                    <label htmlFor="consult-name">
                      お名前 <span className="required">必須</span>
                    </label>
                    <input
                      id="consult-name"
                      type="text"
                      name="name"
                      required
                      maxLength={100}
                      autoComplete="name"
                      placeholder="山田 太郎"
                    />
                  </div>

                  <div className="form-group">
                    <label htmlFor="consult-email">
                      メールアドレス <span className="required">必須</span>
                    </label>
                    <input
                      id="consult-email"
                      type="email"
                      name="email"
                      required
                      maxLength={254}
                      autoComplete="email"
                      placeholder="example@email.com"
                    />
                  </div>

                  <div className="form-group">
                    <label htmlFor="consult-category">
                      挑戦したいことのカテゴリー <span className="required">必須</span>
                    </label>
                    <select id="consult-category" name="category" required defaultValue="">
                      <option value="" disabled>
                        選択してください
                      </option>
                      {CONSULT_IDEA_CATEGORIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="consult-optional-head">
                    <span>以下は任意です（空欄のままでも送信できます）</span>
                  </div>

                  <div className="form-group">
                    <label htmlFor="consult-idea">
                      現在考えている企画やアイデア <span className="optional">任意</span>
                    </label>
                    <textarea
                      id="consult-idea"
                      name="idea"
                      maxLength={CONSULT_IDEA_MAX}
                      rows={5}
                      placeholder="例：地域の食材を使ったお弁当屋を開きたい。まだ漠然としています。"
                      onChange={(e) => setIdeaLength(e.target.value.length)}
                    ></textarea>
                    <p className="apply-count-line">
                      {ideaLength}/{CONSULT_IDEA_MAX}文字
                    </p>
                  </div>

                  <div className="form-group">
                    <label htmlFor="consult-amount">
                      希望する調達金額 <span className="optional">任意</span>
                    </label>
                    <input
                      id="consult-amount"
                      type="text"
                      name="amount"
                      maxLength={CONSULT_AMOUNT_MAX}
                      placeholder="例：100万円（未定でも構いません）"
                    />
                  </div>

                  <div className="form-group">
                    <label htmlFor="consult-other">
                      その他の相談事項 <span className="optional">任意</span>
                    </label>
                    <textarea
                      id="consult-other"
                      name="other"
                      maxLength={CONSULT_OTHER_MAX}
                      rows={4}
                      placeholder="例：相談したい日程の希望、事前に伝えておきたいことなど"
                    ></textarea>
                  </div>

                  <div className="form-row">
                    <div className="form-group">
                      <label htmlFor="consult-age">
                        年齢 <span className="optional">任意</span>
                      </label>
                      <input
                        id="consult-age"
                        type="number"
                        name="age"
                        min={CONSULT_AGE_MIN}
                        max={CONSULT_AGE_MAX}
                        inputMode="numeric"
                        placeholder="40"
                      />
                    </div>
                    <div className="form-group">
                      <label htmlFor="consult-gender">
                        性別 <span className="optional">任意</span>
                      </label>
                      <select id="consult-gender" name="gender" defaultValue="">
                        <option value="">未回答</option>
                        {CONSULT_GENDERS.map((g) => (
                          <option key={g} value={g}>
                            {g}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <p className="consult-privacy-note">
                    ※ 年齢・性別は、ご相談の参考にさせていただくための任意項目です。差し支えなければご記入ください。
                  </p>

                  <label className="apply-agree">
                    <input type="checkbox" name="agree" required />
                    <span>
                      <a href="/privacy" target="_blank" rel="noopener noreferrer">
                        プライバシーポリシー
                      </a>
                      に同意します
                    </span>
                  </label>

                  <button type="submit" className="form-submit" disabled={submitting}>
                    {submitting ? '送信中…' : '無料診断の日時選択へ進む'}
                  </button>
                  <p className="consult-cta-note">
                    無料診断は<span className="consult-cta-strong">オンライン・{CONSULT_MINUTES}分</span>です。
                  </p>
                  <p className="form-note">
                    送信後、このページと確認メールに予約カレンダーのご案内を表示します。
                  </p>
                </form>
              </>
            )}
          </div>
        </div>
      </section>

      <LegalFooter />
    </div>
  );
}
