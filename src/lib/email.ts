import { Resend } from 'resend';
import { normalizeEmail, isValidEmail } from '@/lib/email-address';
import { SITE_ORIGIN } from '@/lib/site-url';
import { referralTermsHtml } from '@/lib/referral-terms';
import { referralShareUrl, siteOrigin } from '@/lib/referral-link';
import { CONSULT_CALENDAR_URL, CONSULT_MINUTES } from '@/lib/seminar-info-content';
import { CONSULT_PAID_STATUS } from '@/lib/consult-booking-shared';
import { buildReferralShareMessage, buildReferralShortMessage } from '@/lib/referral-message';
import { formatMentorList } from '@/lib/mentors';
import { buildConsultMail, type ConsultMailTemplateId } from '@/lib/consult-mail';
import { ADVISOR_BANK_ACCOUNT, advisorBankAccountRows } from '@/lib/advisor-bank-account';
import {
  ADVISOR_BANK,
  ADVISOR_COURSE,
  ADVISOR_CAPACITY_LABEL,
  ADVISOR_FEE_TAX_LABEL,
  ADVISOR_RECEIPT_NOTE,
  NOTICE_NO_GUARANTEE,
  advisorPaymentMethodLabel,
  advisorPaymentNextStep,
  advisorTransferDeadline,
  type AdvisorPaymentMethod,
} from '@/lib/advisor-training-content';
import {
  AI_SEMINAR,
  REAL_SEMINAR,
  PRICE_TAX_NOTE,
  pendingLabel,
  paymentInfoFor,
  PAYMENT_STORE_URL,
  realSessionBreakdown,
  AWARD_EVENT,
  awardBreakdown,
  realTierFor,
  REAL_VENUE,
} from '@/lib/seminar-config';

/**
 * 確認メール送信ユーティリティ — Resend経由
 * ドメイン認証済みの info@local-creation.com から送信
 */

const RESEND_API_KEY = process.env.RESEND_API_KEY || '';

/**
 * 受講オンラインURL（Zoom）— 全イベント共通の固定値（t iku提供）
 */
export const ZOOM_URL = 'https://us02web.zoom.us/j/5034392656?pwd=aWVVYXNQNVNEVm5jZ0R3ZGo3WVc4Zz09';
export const ZOOM_MEETING_ID = '503 439 2656';
export const ZOOM_PASSCODE = '769769';

/** メール本文に挿入する Zoom 情報ブロック */
function zoomBlockHtml(): string {
  return `
    <div style="margin: 16px 0; padding: 16px; background: #F4F8FF; border: 1px solid #CCE0FF; border-radius: 8px; font-size: 14px;">
      <p style="margin: 0 0 8px; font-weight: 700; color: #1A73E8;">📍 受講オンライン（Zoom）</p>
      <p style="margin: 0 0 4px;">URL: <a href="${ZOOM_URL}" style="color: #1A73E8; word-break: break-all;">${ZOOM_URL}</a></p>
      <p style="margin: 0 0 4px;">ミーティングID: <strong>${ZOOM_MEETING_ID}</strong></p>
      <p style="margin: 0;">パスコード: <strong>${ZOOM_PASSCODE}</strong></p>
    </div>
  `;
}

/**
 * お支払い案内ブロック（有料セミナーのみ）
 *
 * 🔴 呼び出し側で pillar を判定し、paymentInfoFor() が null を返す
 *   （＝無料の掲載説明会など）場合はこのブロックを一切出さない。
 * 🔴 リンク先はストアのトップで複数商品が並ぶため、
 *   **選ぶべき商品名と金額を明示**して誤購入を防ぐ。
 */
export function paymentBlockHtml(
  pillar?: number | null,
  eventDate?: string | null,
  eventTitle?: string | null
): string {
  // eventDate はリアル回の参加区分（＝どの決済券か）の判定に要る
  const info = paymentInfoFor(pillar, eventDate, eventTitle);
  if (!info) return '';

  // 🔴 正しい商品が確定していない回は、**リンクを貼らずに**参加費だけ伝える。
  //   金額の近い別商品を買われるより、案内が一手間増える方が安全。
  if (info.linkless) {
    return `
    <div style="margin: 16px 0; padding: 16px; background: #FFF9E6; border: 2px solid #E6B800; border-radius: 8px; font-size: 14px;">
      <p style="margin: 0 0 8px; font-weight: 700; color: #8A6D1F; font-size: 15px;">💳 参加費のお支払いについて</p>
      <p style="margin: 0 0 8px;">参加費は <strong style="font-size: 17px;">${info.priceLabel}</strong> です。</p>
      <p style="margin: 0; font-weight: 700;">参加費のお支払い方法は、追ってご案内いたします。</p>
    </div>
  `;
  }

  // 商品ページ直リンクがあるときは、その1点だけを買ってもらう形にする
  const url = info.productUrl ?? PAYMENT_STORE_URL;
  const pick = info.productUrl
    ? `このリンクは <strong>「${info.productName}」（${info.priceLabel}）</strong> の商品ページです。他の商品と間違えないようご注意ください。`
    : info.productName
      ? `<strong>「${info.productName}」（${info.priceLabel}）</strong>をお選びください。`
      : `<strong>${info.priceLabel}</strong>の商品をお選びください。`;
  return `
    <div style="margin: 16px 0; padding: 16px; background: #FFF9E6; border: 2px solid #E6B800; border-radius: 8px; font-size: 14px;">
      <p style="margin: 0 0 8px; font-weight: 700; color: #8A6D1F; font-size: 15px;">💳 参加費のお支払いについて</p>
      <p style="margin: 0 0 10px;">参加費は <strong style="font-size: 17px;">${info.priceLabel}</strong> です。下記のお支払いページよりお手続きをお願いいたします。</p>
      <p style="margin: 0 0 12px;">
        <a href="${url}" style="display: inline-block; background: #E60012; color: #fff; padding: 12px 22px; border-radius: 6px; font-weight: 700; text-decoration: none;">お支払いページへ進む →</a>
      </p>
      <p style="margin: 0 0 8px; word-break: break-all; font-size: 12px; color: #666;">
        ボタンが開かない場合は、こちらのURLをブラウザに貼り付けてください：<br />
        <a href="${url}" style="color: #1A73E8;">${url}</a>
      </p>
      <p style="margin: 0 0 8px; padding: 10px 12px; background: #FFF; border: 1px solid #E6D9A8; border-radius: 6px;">
        ⚠️ ${info.productUrl ? '' : '<strong>お支払いページには複数の商品が並んでいます。</strong>'}${pick}
      </p>
      <p style="margin: 0; font-weight: 700; color: #E60012;">※お支払いをもってお申し込みが確定となります。</p>
    </div>
  `;
}

/**
 * リアル開催回の会場案内ブロック（Zoom情報の代わり）
 *
 * 🔴 参加区分で案内が変わる。「交流会から参加」の方はセミナー本編に来ないので
 *   セミナー会場の行は出さない（来る時間と場所を間違える）。
 * 🔴 2026-11-22 t iku確定: 懇親会もセミナーと同会場（エデュケーションギャラリー）。
 *   **同じ会場名なら「懇親会会場」の行を2行に分けて出さない**
 *   （同名を並べると別の部屋・別の建物に見える）。会場が再び分かれた場合は
 *   REAL_VENUE.party を変えるだけで2行表示に戻る。
 */
function venueBlockHtml(eventDate?: string | null, eventTitle?: string | null): string {
  const tier = realTierFor(eventDate, eventTitle);
  const main = tier?.venue.main ?? REAL_VENUE.seminar;
  const party = tier ? tier.venue.sub ?? main : REAL_VENUE.party;
  // セミナーのみ参加は懇親会に行かないので「（懇親会も同会場）」を出さない
  const rows = tier?.seminarOnly
    ? `<p style="margin: 0 0 8px;">セミナー会場: <strong>${main}</strong></p>`
    : tier?.partyOnly
    ? `<p style="margin: 0 0 8px;">懇親会会場: <strong>${main}</strong></p>`
    : `<p style="margin: 0 0 4px;">セミナー会場: <strong>${main}</strong>${
        party === main ? '（懇親会も同会場）' : ''
      }</p>
       ${party === main ? '' : `<p style="margin: 0 0 8px;">懇親会会場: <strong>${party}</strong></p>`}`;
  return `
    <div style="margin: 16px 0; padding: 16px; background: #FFFBF0; border: 1px solid #E6D9A8; border-radius: 8px; font-size: 14px;">
      <p style="margin: 0 0 8px; font-weight: 700; color: #8A6D1F;">📍 会場のご案内</p>
      ${rows}
      <p style="margin: 0; font-size: 13px; color: #666;">会場の詳しい住所・アクセス、当日の持ち物などは、開催が近づきましたら改めてご案内します。</p>
    </div>
  `;
}

/**
 * 11/9アワードの会場案内ブロック。
 *
 * 🔴 12/8と違い**参加区分が1つで、参加者は全員が両会場を移動する**。
 *   よって片方だけ出す分岐（12/8の partyOnly 相当）は**作ってはいけない** —
 *   全員が行くのに片方しか出さない経路があれば、それ自体がバグの温床になる。
 */
function awardVenueBlockHtml(): string {
  return `
    <div style="margin: 16px 0; padding: 16px; background: #FFFBF0; border: 1px solid #E6D9A8; border-radius: 8px; font-size: 14px;">
      <p style="margin: 0 0 8px; font-weight: 700; color: #8A6D1F;">📍 会場のご案内</p>
      <p style="margin: 0 0 4px;">表彰式会場: <strong>${AWARD_EVENT.venue.main}</strong></p>
      <p style="margin: 0 0 8px;">懇親会会場: <strong>${AWARD_EVENT.venue.party}</strong></p>
      <p style="margin: 0; font-size: 13px; color: #666;">第二部の終了後、懇親会を行います（会場は当日ご案内します）。会場の詳しい住所・アクセス、当日の持ち物などは、開催が近づきましたら改めてご案内します。</p>
    </div>
  `;
}

/**
 * RESEND_FROM_EMAIL の形式チェック
 * 有効な形式: "email@example.com" または "Name <email@example.com>"
 * コピペで壊れた値（全角括弧・前後余分なスペース・引用符等）は無効とみなし、
 * 安全なデフォルトへフォールバックする。
 */
const DEFAULT_FROM_EMAIL = 'KAMOファンディング <info@local-creation.com>';

function resolveFromEmail(): string {
  const raw = (process.env.RESEND_FROM_EMAIL || '').trim().replace(/\u3000/g, ' ');
  if (!raw) return DEFAULT_FROM_EMAIL;
  // 全角 ＜＞ を半角に、両端の引用符を除去
  const cleaned = raw.replace(/[＜＞]/g, (m) => (m === '＜' ? '<' : '>')).replace(/^["']+|["']+$/g, '');
  const simple = /^[^<>@\s]+@[^<>@\s]+\.[^<>@\s]+$/.test(cleaned);
  const named = /^[^<>{}\[\]]+\s*<[^<>@\s]+@[^<>@\s]+\.[^<>@\s]+>$/.test(cleaned);
  return simple || named ? cleaned : DEFAULT_FROM_EMAIL;
}

const FROM_EMAIL = resolveFromEmail();

const resend = new Resend(RESEND_API_KEY);

interface EmailResult {
  success: boolean;
  error?: string;
}

async function sendEmail(
  /** 単一アドレス、または複数宛先（Resendは配列を受け付ける） */
  to: string | string[],
  subject: string,
  html: string,
  /** テキスト版（任意）。付けるとHTMLが読めない環境でも本文が読める */
  options?: { text?: string }
): Promise<EmailResult> {
  if (!RESEND_API_KEY) {
    return { success: false, error: 'メール送信の設定（APIキー）が未登録です。運営側の設定エラーです' };
  }

  // 🔴 送信直前にも宛先を正規化する（2026-09-24 本番障害の再発防止）。
  //   受付側のチェックを通っていない経路（過去データの再送・管理画面からの
  //   手動送信・事務局宛の固定アドレス）でも、全角や空白で落ちないようにする。
  const recipients = (Array.isArray(to) ? to : [to])
    .map(normalizeEmail)
    .filter(isValidEmail);

  if (recipients.length === 0) {
    return {
      success: false,
      error: `宛先メールアドレスの形式が正しくありません（${Array.isArray(to) ? to.join(', ') : to}）。半角英数字で example@gmail.com の形になっているかご確認ください`,
    };
  }

  try {
    const { error } = await resend.emails.send({
      from: FROM_EMAIL,
      to: recipients,
      subject,
      html,
      ...(options?.text ? { text: options.text } : {}),
    });

    if (error) {
      console.error('Email send error:', error);
      return { success: false, error: toJapaneseEmailError(error.message) };
    }

    return { success: true };
  } catch (err) {
    console.error('Email send error:', err);
    return { success: false, error: 'メールサーバーに接続できませんでした（通信エラー）。時間をおいて再送してください' };
  }
}

/**
 * 送信プロバイダ（Resend）の英語エラーを、運営がそのまま読める日本語にする。
 *
 * 🔴 管理画面の「未着（送信失敗）」に出る文言そのもの（t iku指示 2026-09-24）。
 *   英語のまま出していたため、運営が原因を判断できず問い合わせが発生した。
 *   **「何が起きたか」ではなく「どうすればよいか」まで書く**こと。
 *   未知のメッセージは翻訳せずそのまま返す（握りつぶすと調査不能になる）。
 */
export function toJapaneseEmailError(raw: string | undefined): string {
  const msg = String(raw ?? '').trim();
  if (!msg) return '送信に失敗しました（理由不明）';

  const table: Array<[RegExp, string]> = [
    [/Invalid .?to.? field/i,
      '宛先メールアドレスの形式が正しくありません。申込者の入力ミス（全角文字・スペース・記号の混入など）が考えられます。正しいアドレスを確認のうえ送り直してください'],
    [/Invalid .?from.? field/i,
      '送信元メールアドレスの設定が正しくありません。運営側の設定エラーです（申込者側の問題ではありません）'],
    [/domain is not verified|not verified/i,
      '送信元ドメインの認証が完了していません。運営側の設定エラーです'],
    [/rate limit|too many requests/i,
      '短時間に送りすぎたため制限されました。しばらく待ってから再送してください'],
    [/API key is invalid|unauthorized|invalid_api_key/i,
      'メール送信サービスの認証キーが無効です。運営側の設定エラーです'],
    [/RESEND_API_KEY not configured/i,
      'メール送信の設定（APIキー）が未登録です。運営側の設定エラーです'],
    [/testing emails|can only send testing/i,
      'メール送信サービスがテストモードのため、指定の宛先に送れません。運営側の設定エラーです'],
    [/timeout|ETIMEDOUT|ECONNRESET|network/i,
      '通信エラーで送信できませんでした。時間をおいて再送してください'],
  ];

  for (const [re, ja] of table) {
    if (re.test(msg)) return ja;
  }
  // 未知のエラーは原文を残す（調査できなくなるのを避ける）
  return `送信に失敗しました: ${msg}`;
}

/**
 * 掲載説明会 申込完了メール
 * @param name お名前
 * @param email メールアドレス
 * @param eventTitle イベント名（例: 第1回 KAMOファンディング無料掲載説明会）
 * @param eventDateJa 開催日時の日本語表記（例: 8/18（火）19:30〜21:00）
 */
export async function sendApplyConfirmationEmail(
  name: string,
  email: string,
  eventTitle?: string,
  eventDateJa?: string,
  /** イベント種別。3=リアル開催（会場案内）、2=オンラインセミナー、その他=掲載説明会 */
  pillar?: number | null,
  /**
   * DBの events.event_date（ISO文字列）。
   * リアル回で「セミナー／懇親会」の内訳を出すために使う（表示は eventDateJa が主）。
   */
  eventDate?: string | null
): Promise<EmailResult> {
  const bodyLabel = pillar === 3
    ? 'リアルセミナー＆懇親会'
    : pillar === 4
      ? AWARD_EVENT.shortTitle
      : pillar === 2
        ? 'オンラインセミナー'
        : '掲載説明会';
  const subject = eventTitle ? `【KAMOファンディング】${eventTitle} 申込完了` : `【KAMOファンディング】${bodyLabel} 申込完了`;
  const html = applyConfirmationHtml({ name, eventTitle, eventDateJa, pillar, eventDate });
  return sendEmail(email, subject, html);
}

/**
 * 申込完了メールのHTMLを組み立てる（送信はしない）。
 * 送信処理から切り離してあるので、検証時に本文だけを取り出せる。
 */
export function applyConfirmationHtml({
  name,
  eventTitle,
  eventDateJa,
  pillar,
  eventDate,
}: {
  name: string;
  eventTitle?: string;
  eventDateJa?: string;
  pillar?: number | null;
  eventDate?: string | null;
}): string {
  const isReal = pillar === 3;
  const isAward = pillar === 4;
  const isOnlineSeminar = pillar === 2;
  const headingLabel = isReal
    ? 'リアルセミナー＆懇親会 申込完了'
    : isAward
      ? `${AWARD_EVENT.shortTitle} 申込完了`
      : isOnlineSeminar
        ? 'オンラインセミナー 申込完了'
        : '掲載説明会 申込完了';
  const bodyLabel = isReal
    ? 'リアルセミナー＆懇親会'
    : isAward
      ? AWARD_EVENT.shortTitle
      : isOnlineSeminar
        ? 'オンラインセミナー'
        : '掲載説明会';
  // リアル回は「15:30〜20:30」だけだと懇親会の存在が伝わらないため内訳を添える
  // （ページと同じ値。設定に無い回では null になり、何も足さない）
  const breakdown = isReal
    ? realSessionBreakdown(eventDate, eventTitle)
    : isAward
      ? awardBreakdown()
      : null;
  // 参加区分（セミナーから参加／交流会から参加）。時間・会場・定員がこれで変わる
  const tier = isReal ? realTierFor(eventDate, eventTitle) : null;
  return `
    <div style="font-family: 'Noto Sans JP', sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
      <div style="background: #E60012; color: #fff; padding: 20px; border-radius: 8px 8px 0 0; text-align: center;">
        <h1 style="margin: 0; font-size: 24px;">🔥 KAMOファンディング</h1>
        <p style="margin: 4px 0 0; font-size: 14px;">${headingLabel}</p>
      </div>
      <div style="background: #f9f9f9; padding: 24px; border-radius: 0 0 8px 8px; border: 1px solid #eee;">
        <p>${name}様</p>
        <p>${bodyLabel}への申込を受け付けました。ありがとうございます！</p>
        ${eventTitle ? `<p><strong>参加予定回：</strong>${eventTitle}</p>` : '<p>開催日程が確定次第、改めてご案内いたします。</p>'}
        ${eventDateJa ? `
        <div style="margin-top: 16px; padding: 16px; background: #FFF5F5; border-radius: 8px; font-size: 15px; border: 1px solid #FFD6D6;">
          <p style="margin: 0 0 4px; font-weight: 700; color: #E60012;">📅 開催日時</p>
          <p style="margin: 0; font-size: 18px; font-weight: 700;">${eventDateJa}</p>
          ${breakdown ? `<p style="margin: 6px 0 0; font-size: 14px; color: #444;">${breakdown}</p>` : ''}
        </div>` : ''}
        ${isReal ? `
        <p style="margin-top: 16px; padding: 16px; background: #FFFBF0; border-radius: 8px; font-size: 14px;">
          🏢 ${tier ? `${tier.label}（${tier.timeLabel}）` : '会場開催（セミナー＋懇親会）'}<br />
          💰 参加費：<strong>${tier?.priceLabel ?? pendingLabel(REAL_SEMINAR.price)}</strong><br />
          ${tier && typeof tier.capacity === 'number'
            ? `👥 定員：${tier.capacity}名`
            : tier && !tier.seminarOnly
              ? `👥 定員：${pendingLabel(REAL_SEMINAR.capacity)}${REAL_SEMINAR.capacityParty ? ` / ${pendingLabel(REAL_SEMINAR.capacityParty)}` : ''}`
              : tier
                ? '' // セミナーのみ参加は枠の定員を設定から出さない（DBの定員に任せる）
                : `👥 定員：${pendingLabel(REAL_SEMINAR.capacity)}${REAL_SEMINAR.capacityParty ? ` / ${pendingLabel(REAL_SEMINAR.capacityParty)}` : ''}`}
          ${tier ? `<br /><span style="font-size: 13px; color: #666;">${tier.summary}</span>` : ''}
          ${PRICE_TAX_NOTE ? `<br /><span style="font-size: 12px; color: #666;">${PRICE_TAX_NOTE}</span>` : ''}
        </p>` : isAward ? `
        <p style="margin-top: 16px; padding: 16px; background: #FFFBF0; border-radius: 8px; font-size: 14px;">
          🏢 ${AWARD_EVENT.format}<br />
          💰 参加費：<strong>${pendingLabel(AWARD_EVENT.price)}</strong><br />
          👥 定員：${pendingLabel(AWARD_EVENT.capacity)}
          ${PRICE_TAX_NOTE ? `<br /><span style="font-size: 12px; color: #666;">${PRICE_TAX_NOTE}</span>` : ''}
        </p>` : isOnlineSeminar ? `
        <p style="margin-top: 16px; padding: 16px; background: #F4F8FF; border-radius: 8px; font-size: 14px;">
          💻 オンライン（Zoom）で開催<br />
          💰 参加費：<strong>${pendingLabel(AI_SEMINAR.price)}</strong>
          ${PRICE_TAX_NOTE ? `<br /><span style="font-size: 12px; color: #666;">${PRICE_TAX_NOTE}</span>` : ''}
        </p>` : `
        <p style="margin-top: 16px; padding: 16px; background: #FFF5F5; border-radius: 8px; font-size: 14px;">
          💻 オンライン（Zoom）で開催<br />
          ⏱️ 約90分<br />
          💰 参加費無料
        </p>`}
        ${paymentBlockHtml(pillar, eventDate, eventTitle)}
        ${isReal ? venueBlockHtml(eventDate, eventTitle) : isAward ? awardVenueBlockHtml() : zoomBlockHtml()}
        <p style="margin-top: 20px;">${isReal
          ? (tier
              // 表示は「15:30〜20:30」のような範囲なので、開始時刻だけを取り出して案内する
              // （「15:30〜20:30 の開始時刻までに」は、どの時刻までに来るのか分からない）
              ? `当日は、${tier.timeLabel.split('〜')[0]} までに ${tier.venue.main} へお越しください。`
              : '当日は、開始時刻までに会場へお越しください。')
          : isAward
            // 受付開始と本編開始が別時刻なので、12/8の文（開始時刻のみ）とは分けている
            ? `当日は、${AWARD_EVENT.receptionTimeLabel.replace('受付 ', '').replace('〜', '')}の受付開始以降、${AWARD_EVENT.parts[0].timeLabel.split('〜')[0]}の開始時刻までに ${AWARD_EVENT.venue.main} へお越しください。`
            : '当日、指定の日時までにZoomへアクセスしてください。'}</p>
        <p style="margin-top: 20px; font-size: 12px; color: #999;">
          KAMO FUNDING — 共犯者を集め、夢を叶える場所<br />
          ${SITE_ORIGIN}/
        </p>
      </div>
    </div>
  `;
}

/**
 * Zoom情報変更のご案内メール（申込済みの方への個別連絡）
 *
 * 既存メールと同じ送信基盤・同じ送信元・同じHTML体裁で送る。
 * 呼び出し側が1件ずつ順に呼ぶ前提で、1通ごとに成否を返す。
 * reminder_sent など既存フラグには一切触れない（当日リマインドは通常どおり動く）。
 *
 * @param name お名前（本文の「◯◯様」に差し込む）
 * @param email 宛先
 * @param eventTitle イベント名
 * @param eventDateJa 開催日時の日本語表記（例: 9/15（火）19:30〜21:00）
 */
export async function sendZoomChangeNoticeEmail(
  name: string,
  email: string,
  eventTitle: string,
  eventDateJa: string
): Promise<EmailResult> {
  const subject = `【重要／KAMOファンディング】${eventDateJa.split('（')[0]} 掲載説明会のZoom情報変更のお知らせ`;
  const html = `
    <div style="font-family: 'Noto Sans JP', sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
      <div style="background: #E60012; color: #fff; padding: 20px; border-radius: 8px 8px 0 0; text-align: center;">
        <h1 style="margin: 0; font-size: 24px;">🔥 KAMOファンディング</h1>
        <p style="margin: 4px 0 0; font-size: 14px;">Zoom情報 変更のお知らせ</p>
      </div>
      <div style="background: #f9f9f9; padding: 24px; border-radius: 0 0 8px 8px; border: 1px solid #eee;">
        <p>${name}様</p>
        <p>KAMOファンディング事務局です。<br />
        このたびは「${eventTitle}」にお申し込みいただき、誠にありがとうございます。</p>

        <p style="margin-top: 16px; padding: 16px; background: #FFF5F5; border: 1px solid #FFD6D6; border-radius: 8px;">
          大切なお知らせがございます。<br />
          <strong>当日ご参加いただくZoomの情報が変更となりました。</strong><br />
          <strong style="color: #E60012;">お申し込み完了時にお送りしたメールに記載のURLでは、ご入室いただけません。</strong>
        </p>

        ${zoomBlockHtml()}

        <div style="margin-top: 16px; padding: 16px; background: #FFF5F5; border-radius: 8px; font-size: 15px; border: 1px solid #FFD6D6;">
          <p style="margin: 0 0 4px; font-weight: 700; color: #E60012;">📅 開催日時</p>
          <p style="margin: 0; font-size: 18px; font-weight: 700;">${eventDateJa}</p>
        </div>

        <p style="margin-top: 20px;"><strong>■ お願い</strong><br />
        カレンダーやブックマークに以前のURLを登録されている場合は、お手数ですが上記の新しいURLへの変更をお願いいたします。</p>

        <p style="margin-top: 12px;">当日の朝にも、あらためてご案内のメールをお送りいたします。</p>

        <p style="margin-top: 20px;">ご不便をおかけしまして申し訳ございません。<br />
        当日お会いできるのを楽しみにしております。</p>

        <p style="margin-top: 20px; font-size: 12px; color: #999;">
          KAMO FUNDING — 共犯者を集め、夢を叶える場所<br />
          ${SITE_ORIGIN}/
        </p>
      </div>
    </div>
  `;
  return sendEmail(email, subject, html);
}

/**
 * 開催当日リマインドメール
 * @param name お名前
 * @param email メールアドレス
 * @param eventTitle イベント名
 * @param eventDateJa 開催日時の日本語表記（例: 8/18（火）19:30〜21:00）
 */
export async function sendReminderEmail(
  name: string,
  email: string,
  eventTitle: string,
  eventDateJa: string
): Promise<EmailResult> {
  const subject = `【KAMOファンディング】本日開催: ${eventTitle}`;
  const html = `
    <div style="font-family: 'Noto Sans JP', sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
      <div style="background: #E60012; color: #fff; padding: 20px; border-radius: 8px 8px 0 0; text-align: center;">
        <h1 style="margin: 0; font-size: 24px;">🔥 KAMOファンディング</h1>
        <p style="margin: 4px 0 0; font-size: 14px;">開催リマインド</p>
      </div>
      <div style="background: #f9f9f9; padding: 24px; border-radius: 0 0 8px 8px; border: 1px solid #eee;">
        <p>${name}様</p>
        <p>本日、ご参加予定の下記説明会が開催されます。</p>
        <div style="margin-top: 16px; padding: 16px; background: #FFF5F5; border-radius: 8px; border: 1px solid #FFD6D6;">
          <p style="margin: 0 0 4px; font-weight: 700; color: #E60012;">📅 開催日時</p>
          <p style="margin: 0 0 8px; font-size: 18px; font-weight: 700;">${eventDateJa}</p>
          <p style="margin: 0; font-size: 13px; color: #666;">${eventTitle}</p>
        </div>
        ${zoomBlockHtml()}
        <p style="margin-top: 20px;">それでは、お会いできるのを楽しみにしています！</p>
        <p style="margin-top: 20px; font-size: 12px; color: #999;">
          KAMO FUNDING — 共犯者を集め、夢を叶える場所<br />
          ${SITE_ORIGIN}/
        </p>
      </div>
    </div>
  `;
  return sendEmail(email, subject, html);
}

/**
 * 紹介パートナー登録完了メール
 *
 * 2026-10-26: 専用リンク（/r/<code>）と、そのまま送れる文面テンプレを追加。
 * リンク経由の申込は registrations.referral_code に自動で紐付く。
 */
export const PARTNER_CONFIRMATION_SUBJECT =
  '【KAMOファンディング】紹介パートナー登録完了 — あなた専用の紹介リンク発行';

export function partnerConfirmationHtml({
  name,
  referralCode,
}: {
  name: string;
  referralCode: string;
}): string {
  const safeName = escapeHtml(name);
  const shareUrl = referralShareUrl(referralCode);
  const link = escapeHtml(shareUrl);

  // 文面テンプレは referral-message.ts が正（登録完了画面と同じ文言を使う）
  const shareTemplate = buildReferralShareMessage(name, referralCode);
  const shortTemplate = buildReferralShortMessage(name, referralCode);

  return `
    <div style="font-family: 'Noto Sans JP', sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
      <div style="background: #27AE60; color: #fff; padding: 20px; border-radius: 8px 8px 0 0; text-align: center;">
        <h1 style="margin: 0; font-size: 24px;">🤝 KAMOファンディング</h1>
        <p style="margin: 4px 0 0; font-size: 14px;">紹介パートナー登録完了</p>
      </div>
      <div style="background: #f9f9f9; padding: 24px; border-radius: 0 0 8px 8px; border: 1px solid #eee;">
        <p>${safeName}様</p>
        <p>紹介パートナーの登録が完了しました。ありがとうございます！</p>

        <div style="margin: 20px 0; padding: 20px; background: #fff; border: 2px solid #27AE60; border-radius: 8px; text-align: center;">
          <p style="font-size: 13px; color: #666; margin: 0 0 4px;">あなたの紹介コード</p>
          <p style="font-size: 28px; font-weight: bold; color: #27AE60; font-family: monospace; letter-spacing: 2px; margin: 0;">${escapeHtml(referralCode)}</p>
        </div>

        <p style="margin-top: 20px; font-weight: 700;">あなた専用の紹介リンク</p>
        <p style="margin: 8px 0 0;">
          <a href="${link}" style="color: #27AE60; word-break: break-all; font-weight: 700;">${link}</a>
        </p>
        <p style="margin: 8px 0 0; font-size: 13px; color: #666;">
          このリンクを紹介先に送るだけでOKです。リンクから申し込まれた方は、
          自動であなたの紹介として記録されます（コードの入力は不要）。
        </p>
        <p style="margin: 8px 0 0; font-size: 13px; color: #666;">
          ※ 口頭で伝える場合は「${escapeHtml(referralCode)}」とお伝えください。
          このメールは、あとで使えるように保存しておいてください。
        </p>

        <div style="margin-top: 20px; padding: 16px; background: #fff; border: 1px solid #ddd; border-radius: 8px;">
          <p style="margin: 0 0 8px; font-weight: 700; font-size: 14px;">📋 そのまま送れる文面（メール・LINE向け）</p>
          <p style="margin: 0 0 8px; font-size: 12px; color: #666;">以下の文面をコピーして、そのまま送ってください。</p>
          <pre style="margin: 0; padding: 12px; background: #fafafa; border: 1px solid #eee; border-radius: 6px; font-size: 13px; line-height: 1.7; white-space: pre-wrap; word-break: break-word; font-family: 'Noto Sans JP', sans-serif;">${escapeHtml(shareTemplate)}</pre>
        </div>

        <div style="margin-top: 12px; padding: 16px; background: #fff; border: 1px solid #ddd; border-radius: 8px;">
          <p style="margin: 0 0 8px; font-weight: 700; font-size: 14px;">✉️ 短い文面（SNS・チャット向け）</p>
          <pre style="margin: 0; padding: 12px; background: #fafafa; border: 1px solid #eee; border-radius: 6px; font-size: 13px; line-height: 1.7; white-space: pre-wrap; word-break: break-word; font-family: 'Noto Sans JP', sans-serif;">${escapeHtml(shortTemplate)}</pre>
        </div>

        <p style="margin-top: 20px; padding: 16px; background: #F0FFF0; border-radius: 8px; font-size: 14px;">
          <strong>次のステップ：</strong><br />
          1. 説明会に参加（必須）<br />
          2. 紹介先にKAMOファンディングを紹介（上記リンクを送る）<br />
          3. リンク経由の申込は自動で記録されます<br />
          4. 掲載完了で報酬（対象額の約2%）
        </p>
        <p style="margin-top: 20px; font-size: 12px; color: #999;">
          KAMO FUNDING — 共犯者を集め、夢を叶える場所<br />
          ${siteOrigin()}/
        </p>
      </div>
    </div>
  `;
}

export async function sendPartnerConfirmationEmail(
  name: string,
  email: string,
  referralCode: string
): Promise<EmailResult> {
  return sendEmail(
    email,
    PARTNER_CONFIRMATION_SUBJECT,
    partnerConfirmationHtml({ name, referralCode })
  );
}

/**
 * サポーター登録完了メール
 */
export async function sendSupporterConfirmationEmail(
  name: string,
  email: string,
  referralCode: string
): Promise<EmailResult> {
  const subject = '【KAMOファンディング】プロジェクトサポーター登録完了';
  const html = `
    <div style="font-family: 'Noto Sans JP', sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
      <div style="background: #D4A017; color: #fff; padding: 20px; border-radius: 8px 8px 0 0; text-align: center;">
        <h1 style="margin: 0; font-size: 24px;">🌟 KAMOファンディング</h1>
        <p style="margin: 4px 0 0; font-size: 14px;">プロジェクトサポーター登録完了</p>
      </div>
      <div style="background: #f9f9f9; padding: 24px; border-radius: 0 0 8px 8px; border: 1px solid #eee;">
        <p>${name}様</p>
        <p>プロジェクトサポーターの登録が完了しました。ありがとうございます！</p>
        <div style="margin: 20px 0; padding: 20px; background: #fff; border: 2px solid #D4A017; border-radius: 8px; text-align: center;">
          <p style="font-size: 13px; color: #666; margin: 0 0 4px;">あなたの紹介コード</p>
          <p style="font-size: 28px; font-weight: bold; color: #D4A017; font-family: monospace; letter-spacing: 2px; margin: 0;">${referralCode}</p>
        </div>
        <p style="margin-top: 16px;">KAMOファンディングの「サポーターコミュニティ」へようこそ！</p>
        <p style="margin-top: 16px; padding: 16px; background: #FFFAF0; border-radius: 8px; font-size: 14px;">
          <strong>サポーターの役割：</strong><br />
          📋 事務局サポート（サムネ作成、リターン申請チェック等）<br />
          📱 SNS・ライブ配信サポート<br />
          🤝 KAMOファンパートナー（裏側作業）<br />
          🎉 イベントサポーター（当日の会場手配・受付等）
        </p>
        <p style="margin-top: 16px;">※説明会参加が必須です。開催日程をチェックしてください！</p>
        <p style="margin-top: 20px; font-size: 12px; color: #999;">
          KAMO FUNDING — 共犯者を集め、夢を叶える場所<br />
          ${SITE_ORIGIN}/
        </p>
      </div>
    </div>
  `;
  return sendEmail(email, subject, html);
}

/**
 * パートナーシップ個別説明会（1対1） 申込完了メール
 * 固定日程・Zoom情報は記載せず、日程確定連絡時に個別案内する運用。
 * @param preferredSlots 申込時に入力された希望日時（第1希望 / 第2希望）
 */
export async function sendPartnerSessionConfirmationEmail(
  name: string,
  email: string,
  preferredSlots?: string
): Promise<EmailResult> {
  const subject = '【KAMOファンディング】パートナーシップ個別説明会 申込完了';
  const html = `
    <div style="font-family: 'Noto Sans JP', sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
      <div style="background: #E60012; color: #fff; padding: 20px; border-radius: 8px 8px 0 0; text-align: center;">
        <h1 style="margin: 0; font-size: 24px;">🤝 KAMOファンディング</h1>
        <p style="margin: 4px 0 0; font-size: 14px;">パートナーシップ個別説明会 申込完了</p>
      </div>
      <div style="background: #f9f9f9; padding: 24px; border-radius: 0 0 8px 8px; border: 1px solid #eee;">
        <p>${name}様</p>
        <p>パートナーシップ個別説明会（1対1）への申込を受け付けました。ありがとうございます！</p>
        <p style="margin-top: 16px; padding: 16px; background: #FFF5F5; border-radius: 8px; font-size: 14px;">
          🤝 1対1の個別説明会（オンライン・無料）<br />
          ⏱️ 所要時間の目安: 60分<br />
          💻 オンライン（Zoom）
        </p>
        ${preferredSlots ? `
        <div style="margin-top: 16px; padding: 16px; background: #F4F8FF; border: 1px solid #CCE0FF; border-radius: 8px; font-size: 14px;">
          <p style="margin: 0 0 4px; font-weight: 700; color: #1A73E8;">📅 ご希望日時</p>
          <p style="margin: 0;">${preferredSlots}</p>
        </div>` : ''}
        <p style="margin-top: 16px;">
          <strong>3つのプログラム：</strong><br />
          1. 紹介パートナー — 紹介するだけで対象額（総支援金額ー手数料ー消費税）の約2%<br />
          2. アドバイザー養成講座 — KAMO手数料の20%＋コンサルフィー<br />
          3. プロジェクトサポーター — PR・事務局で伴走サポート
        </p>
        <p style="margin-top: 20px; padding: 16px; background: #FFF9E6; border: 1px solid #FFE9A8; border-radius: 8px;">
          <strong>ご希望日時を確認のうえ、担当者より日程確定のご連絡をします。</strong><br />
          <span style="font-size: 13px; color: #666;">Zoomの参加URLは、日程確定のご連絡時にあわせてご案内いたします。</span>
        </p>
        <p style="margin-top: 20px; font-size: 12px; color: #999;">
          KAMO FUNDING — 共犯者を集め、夢を叶える場所<br />
          ${SITE_ORIGIN}/
        </p>
      </div>
    </div>
  `;
  return sendEmail(email, subject, html);
}

/**
 * 紹介者登録の確認メール（宛先: 紹介パートナー本人）
 * 紹介料規約の全文を同梱する。
 */
export async function sendReferralRegistrationEmail(
  partnerName: string,
  partnerEmail: string,
  info: { referredName: string; relationship: string; referralCode: string }
): Promise<EmailResult> {
  const subject = '【KAMOファンディング】紹介者の登録完了／紹介料規約のご案内';
  const html = `
    <div style="font-family: 'Noto Sans JP', sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
      <div style="background: #0B1D3A; color: #fff; padding: 20px; border-radius: 8px 8px 0 0; text-align: center;">
        <h1 style="margin: 0; font-size: 24px;">🤝 KAMOファンディング</h1>
        <p style="margin: 4px 0 0; font-size: 14px; color: #D4AF37;">紹介者の登録が完了しました</p>
      </div>
      <div style="background: #f9f9f9; padding: 24px; border-radius: 0 0 8px 8px; border: 1px solid #eee;">
        <p>${partnerName}様</p>
        <p>紹介者のご登録ありがとうございます。以下の内容で受け付けました。</p>
        <div style="margin-top: 16px; padding: 16px; background: #fff; border: 1px solid #E6D9A8; border-radius: 8px; font-size: 14px;">
          <p style="margin: 0 0 6px;"><strong>紹介者氏名：</strong>${info.referredName}</p>
          <p style="margin: 0 0 6px;"><strong>ご関係：</strong>${info.relationship}</p>
          <p style="margin: 0;"><strong>紹介コード：</strong>${info.referralCode}</p>
        </div>
        <p style="margin-top: 16px; font-size: 14px;">
          この紹介は紹介コード経由であなたの紹介として記録されました。掲載が完了し募集が終了した時点で、
          対象額（総支援金額から手数料・手数料に係る消費税を控除した額）の<strong>2%</strong>が紹介料として確定し、登録メールアドレス宛に明細を発行のうえ、
          <strong>終了月の翌々月末</strong>に指定口座へお支払いします。
        </p>
        <p style="margin-top: 20px; font-size: 13px; color: #666;">
          ご登録時にご同意いただいた紹介料規約の全文を、控えとして以下に記載します。
        </p>
        ${referralTermsHtml()}
        <p style="margin-top: 20px; font-size: 12px; color: #999;">
          KAMO FUNDING — 共犯者を集め、夢を叶える場所<br />
          ${SITE_ORIGIN}/
        </p>
      </div>
    </div>
  `;
  return sendEmail(partnerEmail, subject, html);
}

/**
 * 通知先メールアドレスを解決する。
 * 環境変数 ADMIN_NOTIFY_EMAIL（カンマ区切りで複数指定可）を優先し、
 * 未設定の場合は info@local-creation.com にフォールバックする。
 * → 宛先の変更・追加をコード修正なしで行える。
 */
export function resolveAdminNotifyEmails(): string[] {
  const raw = (process.env.ADMIN_NOTIFY_EMAIL || '').trim();
  const fallback = 'info@local-creation.com';
  if (!raw) return [fallback];
  const list = raw
    .split(',')
    .map(s => s.trim())
    .filter(s => s.includes('@'));
  return list.length > 0 ? list : [fallback];
}

/** JSTの「YYYY年M月D日(曜) HH:MM」表記を返す */
function formatJstDateTime(d: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Tokyo',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hour12: false,
  }).formatToParts(d).reduce((a, p) => {
    if (p.type !== 'literal') a[p.type] = p.value;
    return a;
  }, {} as Record<string, string>);
  const wd = ['日', '月', '火', '水', '木', '金', '土'][
    new Date(Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day))).getUTCDay()
  ];
  return `${Number(parts.year)}年${Number(parts.month)}月${Number(parts.day)}日(${wd}) ${parts.hour}:${parts.minute}`;
}

export interface PartnerSessionNotifyInfo {
  name: string;
  email: string;
  company?: string | null;
  profession?: string | null;
  programInterest?: string | null;
  /** 第1希望（日本語整形済み。例: 2026/8/25（月）14:00） */
  preferredSlot1?: string | null;
  /** 第2希望（同上） */
  preferredSlot2?: string | null;
  message?: string | null;
  registrationId?: string | null;
}

const PROGRAM_INTEREST_LABELS: Record<string, string> = {
  partner: '紹介パートナー',
  advisor: 'アドバイザー養成講座',
  supporter: 'プロジェクトサポーター',
  all: 'すべて聞いてから決めたい',
};

/**
 * 個別説明会（1対1）の新規申込を運営に通知するメール。
 * 申込者への確認メールとは別に送る（運営の対応漏れ防止）。
 */
export async function sendPartnerSessionAdminNotification(
  info: PartnerSessionNotifyInfo
): Promise<EmailResult> {
  const to = resolveAdminNotifyEmails();
  const appliedAt = formatJstDateTime();
  const slot1 = info.preferredSlot1?.trim() || '（未入力）';
  const slot2 = info.preferredSlot2?.trim() || '（未入力）';
  const programLabel = info.programInterest
    ? (PROGRAM_INTEREST_LABELS[info.programInterest] || info.programInterest)
    : '（未選択）';

  const subject = `【個別説明会】新規申込：${info.name}様（第1希望 ${slot1}）`;

  const row = (label: string, value: string) => `
    <tr>
      <th style="text-align:left; padding:8px 12px; background:#F4F6FA; border:1px solid #E3E8F0; font-size:13px; color:#0B1D3A; white-space:nowrap; vertical-align:top;">${label}</th>
      <td style="padding:8px 12px; border:1px solid #E3E8F0; font-size:14px;">${value || '（未入力）'}</td>
    </tr>`;

  const html = `
    <div style="font-family: 'Noto Sans JP', sans-serif; max-width: 640px; margin: 0 auto; padding: 20px;">
      <div style="background: #0B1D3A; color: #fff; padding: 18px 20px; border-radius: 8px 8px 0 0;">
        <h1 style="margin: 0; font-size: 19px;">🤝 個別説明会 新規申込</h1>
        <p style="margin: 4px 0 0; font-size: 13px; color: #D4AF37;">申込日時: ${appliedAt}（JST）</p>
      </div>
      <div style="background: #fff; padding: 20px; border: 1px solid #eee; border-top: none;">
        <div style="margin-bottom: 16px; padding: 14px 16px; background: #FFFBF0; border: 1px solid #E6D9A8; border-radius: 8px;">
          <p style="margin: 0 0 4px; font-size: 13px; font-weight: 700; color: #8A6D1F;">📅 ご希望日時</p>
          <p style="margin: 0; font-size: 15px;"><strong>第1希望:</strong> ${slot1}</p>
          <p style="margin: 2px 0 0; font-size: 15px;"><strong>第2希望:</strong> ${slot2}</p>
        </div>
        <table style="width: 100%; border-collapse: collapse;">
          ${row('お名前', info.name)}
          ${row('メールアドレス', `<a href="mailto:${info.email}" style="color:#1A73E8;">${info.email}</a>`)}
          ${row('会社・団体名', info.company || '')}
          ${row('職業・専門分野', info.profession || '')}
          ${row('興味のあるプログラム', programLabel)}
          ${row('質問・メッセージ', (info.message || '').replace(/\n/g, '<br />'))}
        </table>
        <p style="margin: 18px 0 0;">
          <a href="${SITE_ORIGIN}/admin"
             style="display:inline-block; background:#0B1D3A; color:#fff; padding:12px 24px; border-radius:6px; font-weight:700; font-size:14px; text-decoration:none;">
            管理画面で確認する →
          </a>
        </p>
        <p style="margin: 14px 0 0; font-size: 12px; color: #999;">
          日程調整のご連絡をお願いします。${info.registrationId ? `<br />申込ID: ${info.registrationId}` : ''}
        </p>
      </div>
    </div>
  `;

  // 複数宛先に対応（Resend は to に配列を渡せる）
  return sendEmail(to.length === 1 ? to[0] : to, subject, html);
}

/**
 * AIクラファンページ生成の事務局リマインドメール（t iku指示 2026-09-13）。
 *
 * 🔴 設計の前提:
 *  - **「AIで生成する」を押して生成が成功するたびに自動送信**する。
 *    「結果をKAMOに送信」ボタンとは独立（試し打ちや作り直しも全部届く仕様）。
 *  - **送信の失敗が生成を失敗させない。** 呼び出し側は待たずに投げるか、
 *    結果を無視する。ユーザーは自分の生成結果が見られれば目的を達しており、
 *    事務局通知の失敗で画面がエラーになるのは筋が違う。
 *  - **DB（ai_generations）とは完全に独立**。マイグレーション未実行でも届く。
 *  - 件名で案件と回数を見分けられるようにする（同一案件の再生成が並ぶ前提）。
 *  - 事務局宛＝内部宛なので、**メールアドレス・電話番号・実施名・プロフィールを
 *    載せてよい**（公開物への露出を禁じたのは掲載JSON・PDF・プロンプト）。
 *    口座は既存方針どおり**マスク**する。
 */
export const AI_GENERATION_NOTIFY_EMAIL = 'info@local-creation.com';

export interface AiGenerationNotifyInput {
  /** 生成されたタイトル */
  title: string;
  subtitle?: string;
  goalAmount?: number;
  /** 生成モード（live / mock / mock_fallback） */
  mode?: string;
  creatorName?: string;
  /** プロジェクト実施名（個人・法人・団体名） */
  projectEntityName?: string;
  /** 事務局提出用の連絡先。掲載物には出さないが、この内部メールには載せる */
  contactEmail?: string;
  contactPhone?: string;
  creatorProfile?: string;
  industry?: string;
  businessDescription?: string;
  /** 名称案3案（文字数付きで出す） */
  titleProposals?: string[];
  /** SNS・サイトのリンク。**入力があったキーだけ**が入る（空欄の行を出さない） */
  links?: { x?: string; facebook?: string; instagram?: string; website?: string };
  /** 口座のマスク済み表示（生値は渡さない） */
  bankMasked?: string;
}

/** 生成日時（JST）の表示。件名・本文冒頭で使う */
function nowJst(): string {
  return new Intl.DateTimeFormat('ja-JP', {
    timeZone: 'Asia/Tokyo',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit',
  }).format(new Date());
}

export function aiGenerationNotifySubject(input: AiGenerationNotifyInput): string {
  // 同一案件の再生成が並ぶので、**件名だけで案件と回数（＝日時）が判別できる**ようにする
  const entity = (input.projectEntityName || '実施名未入力').trim();
  const creator = (input.creatorName || '起案者未入力').trim();
  return `【AIクラファンページ生成】${entity} / ${creator}（${nowJst()}）`;
}

export function aiGenerationNotifyHtml(input: AiGenerationNotifyInput): string {
  const row = (label: string, value?: string | number | null) =>
    value === undefined || value === null || value === ''
      ? ''
      : `<tr><th style="text-align:left;padding:6px 12px 6px 0;color:#666;font-weight:600;white-space:nowrap;vertical-align:top;">${label}</th><td style="padding:6px 0;white-space:pre-wrap;">${escapeHtml(String(value))}</td></tr>`;

  const proposals = (input.titleProposals ?? [])
    .map((t, i) => `<li>案${i + 1}: ${escapeHtml(t)}（${Array.from(t).length}文字）</li>`)
    .join('');

  return `
    <div style="font-family: 'Noto Sans JP', sans-serif; max-width: 680px; margin: 0 auto; padding: 20px;">
      <div style="background:#E60012;color:#fff;padding:16px 20px;border-radius:8px 8px 0 0;">
        <h1 style="margin:0;font-size:18px;">AIクラファンページが生成されました</h1>
        <p style="margin:4px 0 0;font-size:13px;">生成日時: ${nowJst()}（JST）</p>
      </div>
      <div style="border:1px solid #eee;border-top:none;border-radius:0 0 8px 8px;padding:20px;">
        <table style="width:100%;border-collapse:collapse;font-size:14px;">
          ${row('タイトル', input.title)}
          ${row('サブタイトル', input.subtitle)}
          ${row('希望額', input.goalAmount ? `¥${input.goalAmount.toLocaleString()}` : '')}
          ${row('生成モード', input.mode)}
          ${row('起案者名', input.creatorName)}
          ${row('プロジェクト実施名', input.projectEntityName)}
          ${row('メールアドレス', input.contactEmail)}
          ${row('電話番号', input.contactPhone)}
          ${row('業種', input.industry)}
          ${row('事業概要', input.businessDescription)}
          ${row('プロフィール', input.creatorProfile)}
          ${row('X', input.links?.x)}
          ${row('Facebook', input.links?.facebook)}
          ${row('Instagram', input.links?.instagram)}
          ${row('HP・ブログ', input.links?.website)}
          ${row('支援金振込口座', input.bankMasked)}
        </table>
        ${proposals ? `<div style="margin-top:16px;"><p style="margin:0 0 6px;font-weight:700;font-size:14px;">プロジェクト名称の提案</p><ul style="margin:0;padding-left:20px;font-size:14px;">${proposals}</ul></div>` : ''}
        <p style="margin-top:20px;font-size:12px;color:#999;">
          このメールは /ai-tool で「AIで生成する」が押されるたびに自動送信されます（生成結果の保存とは独立）。
        </p>
      </div>
    </div>
  `;
}

/** HTMLメールに素の入力値を埋めるのでエスケープする */
function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * 事務局へリマインドを送る。**例外を投げない**（生成を壊さないため）。
 * RESEND_API_KEY 未設定の環境では success:false を返すだけで何も起きない。
 */
export async function sendAiGenerationNotifyEmail(
  input: AiGenerationNotifyInput
): Promise<EmailResult> {
  try {
    return await sendEmail(
      AI_GENERATION_NOTIFY_EMAIL,
      aiGenerationNotifySubject(input),
      aiGenerationNotifyHtml(input)
    );
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e);
    console.error('AI生成リマインドメールの送信に失敗:', error);
    return { success: false, error };
  }
}

/**
 * AIシート提出後のフォロー（リマインド）メール — 2026-12-02 t iku依頼。
 *
 * 位置づけ:
 *  - **AIツール（/ai-tool）でシートを送信した本人**に送る。事務局宛の生成通知
 *    （sendAiGenerationNotifyEmail）とは別物。
 *  - 提出から1日後に「承認待ち」を作り、**管理画面で生島さん（事務局）が承認してから**
 *    送る（t iku指示 2026-12-02）。このファイルは本文の組み立てと送信だけを持つ。
 *  - 文面は t iku が初谷さん向けに書いた返信パターンを、単独メール用に整えたもの。
 *    30分の整理面談に招く。実施時期の話はしない（プレッシャーをかけない）。
 *  - 予約リンクは今ある無料診断のカレンダー（CONSULT_CALENDAR_URL）を使う。
 *    30分専用のリンクができたら、この1箇所を差し替える。
 */
export const AI_SHEET_FOLLOWUP_SUBJECT =
  '【KAMOファンディング】AIシートのご提出ありがとうございました';

/** フォロー文面の予約リンク（30分面談用の専用リンクができたらここを差し替える） */
export const AI_FOLLOWUP_BOOKING_URL = CONSULT_CALENDAR_URL;

export function aiSheetFollowUpHtml(params: {
  /** 起案者名（ヒアリングの入力値）。空なら「ご担当者」 */
  name?: string;
  /** 生成された案件名。あれば1行だけ添える */
  title?: string;
}): string {
  const rawName = (params.name || '').trim();
  const safeName = escapeHtml(rawName || 'ご担当者');
  const rawTitle = (params.title || '').trim();
  const titleLine = rawTitle
    ? `<p>「${escapeHtml(rawTitle)}」の内容を、事務局で確認しております。</p>`
    : '';
  return `
    <div style="font-family: 'Noto Sans JP', sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
      <div style="background: #E60012; color: #fff; padding: 20px; border-radius: 8px 8px 0 0;">
        <h1 style="margin: 0; font-size: 22px;">KAMOファンディング</h1>
        <p style="margin: 6px 0 0; font-size: 13px;">AIクラファンページ作成ツール</p>
      </div>
      <div style="background: #f9f9f9; padding: 24px; border: 1px solid #eee; border-radius: 0 0 8px 8px;">
        <p>${safeName}様</p>
        <p>KAMOファンディング事務局です。<br />
        先日は、AIクラファンページのシートをご提出いただきありがとうございました。</p>
        ${titleLine}

        <div style="margin: 20px 0; padding: 16px; background: #FFF5F5; border: 1px solid #FFD6D6; border-radius: 8px;">
          <p style="margin: 0 0 8px; font-weight: 700; color: #E60012;">1点だけ伺わせてください。</p>
          <p style="margin: 0; font-size: 16px; font-weight: 700;">
            シートを書いてみて、迷いが出たところや、ご不安なところはありましたか？
          </p>
        </div>

        <p>もしございましたら、ご提出いただいた内容をもとに、いま一番整理したい点と、
        前に進めるために何を確認していくかを、30分ほどオンラインで一緒に整理しませんか。</p>

        <p style="margin: 20px 0;">
          <a href="${AI_FOLLOWUP_BOOKING_URL}" style="display: inline-block; background: #E60012; color: #fff; padding: 12px 22px; border-radius: 6px; font-weight: 700; text-decoration: none;">面談の日時を選ぶ →</a>
        </p>
        <p style="margin: 0 0 8px; word-break: break-all; font-size: 12px; color: #666;">
          ボタンが開かない場合は、こちらのURLをブラウザに貼り付けてください：<br />
          <a href="${AI_FOLLOWUP_BOOKING_URL}" style="color: #1A73E8;">${AI_FOLLOWUP_BOOKING_URL}</a>
        </p>

        <p>クラファンの実施時期などは、後ほど考えていただければ大丈夫です。</p>

        <p style="margin-top: 20px;">KAMOファンディング事務局</p>

        <p style="margin-top: 20px; font-size: 12px; color: #999;">
          KAMO FUNDING — 共犯者を集め、夢を叶える場所<br />
          ${SITE_ORIGIN}/
        </p>
      </div>
    </div>
  `;
}

/**
 * AIシート提出者へのフォロー（リマインド）メールを送る。
 * 例外は投げず、成否を返すだけ（cronを止めない）。
 */
export async function sendAiSheetFollowUpEmail(
  email: string,
  params: { name?: string; title?: string }
): Promise<EmailResult> {
  try {
    return await sendEmail(email, AI_SHEET_FOLLOWUP_SUBJECT, aiSheetFollowUpHtml(params));
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e);
    console.error('AIシートのフォロー（リマインド）メール送信に失敗:', error);
    return { success: false, error };
  }
}

/**
 * フォロー送信の **承認依頼** を事務局（生島さん）へ送る。
 * t iku指示 2026-12-02「送信する前に必ず生島まで確認」。
 * 宛先は事務局の共有アドレス。個別の宛先が決まったらここを差し替える。
 */
export const AI_FOLLOWUP_APPROVER_EMAIL = 'info@local-creation.com';

export interface AiFollowupApprovalItem {
  name?: string | null;
  title?: string | null;
  email: string;
  submittedAt: string;
}

export function aiFollowupApprovalSubject(count: number): string {
  return `【要確認】AIシートのフォロー送信 ${count}件（管理画面で承認してください）`;
}

export function aiFollowupApprovalHtml(items: AiFollowupApprovalItem[]): string {
  const rows = items
    .map(
      (it, i) => `<tr>
        <td style="padding:8px 10px;border-bottom:1px solid #eee;">${i + 1}</td>
        <td style="padding:8px 10px;border-bottom:1px solid #eee;">${escapeHtml(it.name || '—')}</td>
        <td style="padding:8px 10px;border-bottom:1px solid #eee;">${escapeHtml(it.title || '—')}</td>
        <td style="padding:8px 10px;border-bottom:1px solid #eee;word-break:break-all;">${escapeHtml(it.email)}</td>
        <td style="padding:8px 10px;border-bottom:1px solid #eee;white-space:nowrap;">${escapeHtml(it.submittedAt)}</td>
      </tr>`
    )
    .join('');
  return `
    <div style="font-family: 'Noto Sans JP', sans-serif; max-width: 680px; margin: 0 auto; padding: 20px;">
      <div style="background:#E60012;color:#fff;padding:16px 20px;border-radius:8px 8px 0 0;">
        <h1 style="margin:0;font-size:18px;">AIシートのフォロー送信 — 承認待ち ${items.length}件</h1>
      </div>
      <div style="border:1px solid #eee;border-top:none;border-radius:0 0 8px 8px;padding:20px;font-size:14px;">
        <p style="margin:0 0 12px;">AIシートをご提出いただいた方へのフォローメールが、送信待ちになっています。<br />
        <strong>送信する前に、内容と宛先をご確認ください。</strong>（自動では送られません）</p>
        <table style="width:100%;border-collapse:collapse;font-size:13px;">
          <thead>
            <tr style="background:#f7f7f7;text-align:left;">
              <th style="padding:8px 10px;">#</th>
              <th style="padding:8px 10px;">起案者</th>
              <th style="padding:8px 10px;">案件名</th>
              <th style="padding:8px 10px;">宛先</th>
              <th style="padding:8px 10px;">提出日時</th>
            </tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
        <p style="margin:20px 0 8px;">
          <a href="${SITE_ORIGIN}/admin" style="display:inline-block;background:#E60012;color:#fff;padding:12px 22px;border-radius:6px;font-weight:700;text-decoration:none;">管理画面で確認・承認する →</a>
        </p>
        <p style="margin:0 0 8px;word-break:break-all;font-size:12px;color:#666;">
          ${SITE_ORIGIN}/admin<br />
          「AI生成結果」タブの上に承認待ちの一覧が出ます。承認すると1通ずつ送信されます。
        </p>
        <p style="margin:12px 0 0;font-size:12px;color:#666;">
          ※ このメールはフォロー送信の対象が新しく出た日だけ届きます（毎日ではありません）。
        </p>
      </div>
    </div>
  `;
}

export async function sendAiFollowupApprovalRequestEmail(
  items: AiFollowupApprovalItem[]
): Promise<EmailResult> {
  try {
    return await sendEmail(
      AI_FOLLOWUP_APPROVER_EMAIL,
      aiFollowupApprovalSubject(items.length),
      aiFollowupApprovalHtml(items)
    );
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e);
    console.error('フォロー承認依頼メールの送信に失敗:', error);
    return { success: false, error };
  }
}

/** 掲載申込書（Web申込）の事務局への通知先 */
export const LISTING_APPLICATION_NOTIFY_EMAIL = 'info@local-creation.com';

export interface ListingApplicationNotifyInput {
  companyName: string;
  representative?: string;
  companyPostalCode?: string;
  companyAddress?: string;
  contactName: string;
  contactPhone?: string;
  contactEmail: string;
  contactPostalCode?: string;
  contactAddress?: string;
  projectName?: string;
  projectSummary?: string;
  /** 主な販売予定品目（概要の直下） */
  sellingItems?: string;
  projectType?: string;
  goalAmount?: number | null;
  recruitStartHope?: string;
  recruitEndHope?: string;
  supportHope?: string;
  /**
   * 🔴 口座は「銀行名 ****下4桁」のマスク文字列だけを受ける。
   *   口座番号の全体をメール本文に載せない（メールは転送・誤送信の経路になる）。
   *   全体は管理画面の詳細でのみ確認する。
   */
  bankMasked?: string;
  remarks?: string;
  agency?: string;
}

export function listingApplicationNotifySubject(
  input: ListingApplicationNotifyInput
): string {
  const company = (input.companyName || '会社名未入力').trim();
  const project = (input.projectName || 'プロジェクト名未入力').trim();
  return `【掲載申込】${company} / ${project}（${nowJst()}）`;
}

export function listingApplicationNotifyHtml(
  input: ListingApplicationNotifyInput
): string {
  const row = (label: string, value?: string | number | null) =>
    value === undefined || value === null || value === ''
      ? ''
      : `<tr><th style="text-align:left;padding:6px 12px 6px 0;color:#666;font-weight:600;white-space:nowrap;vertical-align:top;">${label}</th><td style="padding:6px 0;white-space:pre-wrap;">${escapeHtml(String(value))}</td></tr>`;

  const section = (title: string, rows: string) =>
    rows.trim()
      ? `<p style="margin:18px 0 4px;font-weight:700;font-size:14px;color:#E60012;">${title}</p>
         <table style="width:100%;border-collapse:collapse;font-size:14px;">${rows}</table>`
      : '';

  return `
    <div style="font-family: 'Noto Sans JP', sans-serif; max-width: 680px; margin: 0 auto; padding: 20px;">
      <div style="background:#E60012;color:#fff;padding:16px 20px;border-radius:8px 8px 0 0;">
        <h1 style="margin:0;font-size:18px;">掲載申込書が送信されました</h1>
        <p style="margin:4px 0 0;font-size:13px;">受付日時: ${nowJst()}（JST）</p>
      </div>
      <div style="border:1px solid #eee;border-top:none;border-radius:0 0 8px 8px;padding:20px;">
        ${section('申込者（会社）', [
          row('会社名', input.companyName),
          row('役職・氏名', input.representative),
          row('郵便番号', input.companyPostalCode),
          row('住所', input.companyAddress),
        ].join(''))}
        ${section('プロジェクト担当者', [
          row('氏名', input.contactName),
          row('電話番号', input.contactPhone),
          row('メールアドレス', input.contactEmail),
          row('郵便番号', input.contactPostalCode),
          row('住所', input.contactAddress),
        ].join(''))}
        ${section('プロジェクト', [
          row('プロジェクト名', input.projectName),
          row('概要', input.projectSummary),
          row('主な販売予定品目', input.sellingItems),
          row('種類', input.projectType),
          row('目標金額', input.goalAmount ? `¥${input.goalAmount.toLocaleString()}` : ''),
          row('募集開始希望日', input.recruitStartHope),
          row('募集終了希望日', input.recruitEndHope),
          row('ページ作成・実施アドバイスサポート', input.supportHope),
        ].join(''))}
        ${section('その他', [
          row('プロジェクト資金 振込先', input.bankMasked),
          row('特記事項／特約事項', input.remarks),
          row('代理店', input.agency),
        ].join(''))}
        <p style="margin-top:20px;font-size:12px;color:#999;">
          このメールは掲載申込フォームが送信されるたびに自動送信されます。<br>
          🔴 口座番号は下4桁のみ記載しています。全体は管理画面の「掲載申し込み」→ 詳細でご確認ください。
        </p>
      </div>
    </div>
  `;
}

/**
 * 事務局へ掲載申込の通知を送る。**例外を投げない**（申込の保存を壊さないため）。
 * RESEND_API_KEY 未設定の環境では success:false を返すだけで何も起きない。
 */
export async function sendListingApplicationNotifyEmail(
  input: ListingApplicationNotifyInput
): Promise<EmailResult> {
  try {
    return await sendEmail(
      LISTING_APPLICATION_NOTIFY_EMAIL,
      listingApplicationNotifySubject(input),
      listingApplicationNotifyHtml(input)
    );
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e);
    console.error('掲載申込の通知メール送信に失敗:', error);
    return { success: false, error };
  }
}

/**
 * 第3回 掲載説明会 お誘いメール（過去回の申込者で、今回未申込の方へ）
 *
 * 位置づけ:
 *  - 申込完了・リマインド・Zoom変更のいずれでもない**単発の案内**。
 *  - 件名は `【ご案内／KAMOファンディング】…` で始める。既存は
 *    `【KAMOファンディング】…`（申込完了・当日リマインド）と
 *    `【重要／KAMOファンディング】…`（Zoom変更）なので、
 *    **Gmailの件名前方一致でのスレッド結合を避ける**ためにここを変える。
 *  - 本文は差し込みが氏名のみ。文面は t iku 承認済みのものを
 *    `seminarInviteHtml()` に閉じ込めてあり、送信処理とは分離している
 *    （承認前でも本文だけ取り出して確認できる）。
 *
 * 呼び出し側は1件ずつ順に呼ぶ。1通ごとに成否を返す。
 * registrations 側のフラグ（reminder_sent 等）には**一切触れない**。
 */
export function seminarInviteSubject(eventDateJa: string): string {
  // 件名の日付も event_date 由来の文字列から作る。
  // eventDateJa = "9/15（火）19:30〜21:00" → 件名は "9/15 19:30〜"
  const md = eventDateJa.split('（')[0];                     // "9/15"
  const start = eventDateJa.split('）')[1]?.split('〜')[0] ?? ''; // "19:30"
  return `【ご案内／KAMOファンディング】第3回 無料掲載説明会（${md} ${start}〜）`;
}

export function seminarInviteHtml(params: {
  name: string;
  eventTitle: string;
  /**
   * 年を含む正式表記。例: "2026年9月15日（火）19:30〜21:00"
   *
   * 🔴 曜日を文面にベタ書きしないこと。人が手で書いた曜日は年が変わるとずれる
   *    （2026/9/15 は火曜、2025年の同日は月曜）。必ず event_date から算出する。
   */
  eventDateFullJa: string;
}): string {
  const { name, eventTitle, eventDateFullJa } = params;
  // 氏名は入力値なのでエスケープする（姓名に記号が入っていても崩れない）
  const safeName = escapeHtml(name);
  return `
    <div style="font-family: 'Noto Sans JP', sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
      <div style="background: #E60012; color: #fff; padding: 20px; border-radius: 8px 8px 0 0; text-align: center;">
        <h1 style="margin: 0; font-size: 24px;">🔥 KAMOファンディング</h1>
        <p style="margin: 4px 0 0; font-size: 14px;">第3回 無料掲載説明会のご案内</p>
      </div>
      <div style="background: #f9f9f9; padding: 24px; border-radius: 0 0 8px 8px; border: 1px solid #eee;">
        <p>${safeName}様</p>
        <p>KAMOファンディング事務局です。<br />
        先日の無料掲載説明会にご参加・お申し込みいただき、誠にありがとうございました。</p>

        <p style="margin-top: 16px;">このたび<strong>第3回 無料掲載説明会</strong>を開催いたします。<br />
        <strong>内容は前回と同じ流れ</strong>ですので、前回ご都合が合わなかった方、もう一度ご覧になりたい方、
        ご紹介したい方がいらっしゃる方もお気軽にご参加ください。</p>

        <div style="margin-top: 16px; padding: 16px; background: #FFF5F5; border-radius: 8px; border: 1px solid #FFD6D6;">
          <p style="margin: 0 0 4px; font-weight: 700; color: #E60012;">📅 開催日時</p>
          <p style="margin: 0 0 8px; font-size: 18px; font-weight: 700;">${eventDateFullJa}</p>
          <p style="margin: 0 0 4px; font-size: 13px; color: #666;">${eventTitle}</p>
          <p style="margin: 0; font-size: 14px;">💻 オンライン（Zoom）／⏱️ 約90分／💰 参加費無料</p>
        </div>

        <p style="margin-top: 16px;">
          お申し込みはこちらから承っております。<br />
          <a href="${SITE_ORIGIN}/seminar-info"
             style="color: #E60012; font-weight: 700; word-break: break-all;">${SITE_ORIGIN}/seminar-info</a>
        </p>

        <p style="margin-top: 16px; padding: 16px; background: #FFFDF0; border: 1px solid #F2E6B8; border-radius: 8px; font-size: 14px;">
          🔥 <strong>AIクラファンページ作成ツール</strong>をご用意しました。
          ヒアリングに答えるだけで、クラウドファンディングの掲載ページの原案が数分でできあがります。
          説明会でも使い方をご紹介します。
        </p>

        <p style="margin-top: 20px;">当日お会いできるのを楽しみにしております。</p>

        <p style="margin-top: 20px; font-size: 12px; color: #999;">
          KAMO FUNDING — 共犯者を集め、夢を叶える場所<br />
          ${SITE_ORIGIN}/
        </p>
      </div>
    </div>
  `;
}

export async function sendSeminarInviteEmail(
  name: string,
  email: string,
  eventTitle: string,
  eventDateJa: string,
  eventDateFullJa: string
): Promise<EmailResult> {
  return sendEmail(
    email,
    seminarInviteSubject(eventDateJa),
    seminarInviteHtml({ name, eventTitle, eventDateFullJa })
  );
}

/**
 * アンケート回答ページのURL（回を指定）。
 * オリジンは referral-link.ts の siteOrigin() に一本化している
 * （独自ドメインへ移行するときは NEXT_PUBLIC_SITE_URL を設定すれば全メールが追随する）。
 */
export function surveyUrlFor(eventId: string): string {
  return `${siteOrigin()}/survey?event=${encodeURIComponent(eventId)}`;
}

/**
 * 掲載説明会後アンケートのご案内メール（件名はPM指定 2026-10-17）。
 *
 * 🔴 件名・本文の日付をベタ書きしない。配布は「終了した回」に対して行うため、
 *    回ごとの event_date から算出した表記を渡す。
 */
export const SURVEY_INVITE_SUBJECT =
  '【ご協力のお願い／KAMOファンディング】ご参加いただいた掲載説明会について、2分のアンケート';

export function surveyInviteHtml(params: {
  name: string;
  eventTitle: string;
  /** 年を含む正式表記。例: "2026年10月14日（水）19:30〜21:00" */
  eventDateFullJa: string;
  /** 回答ページのURL */
  surveyUrl: string;
}): string {
  const { name, eventTitle, eventDateFullJa, surveyUrl } = params;
  const safeName = escapeHtml(name);
  return `
    <div style="font-family: 'Noto Sans JP', sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
      <div style="background: #E60012; color: #fff; padding: 20px; border-radius: 8px 8px 0 0; text-align: center;">
        <h1 style="margin: 0; font-size: 24px;">🔥 KAMOファンディング</h1>
        <p style="margin: 4px 0 0; font-size: 14px;">掲載説明会アンケートのご協力のお願い</p>
      </div>
      <div style="background: #f9f9f9; padding: 24px; border-radius: 0 0 8px 8px; border: 1px solid #eee;">
        <p>${safeName}様</p>
        <p>KAMOファンディング事務局です。<br />
        先日は無料掲載説明会にお申し込みいただき、誠にありがとうございました。<br />
        当日ご参加いただけなかった方にもお送りしています。</p>

        <div style="margin-top: 16px; padding: 16px; background: #FFF5F5; border-radius: 8px; border: 1px solid #FFD6D6;">
          <p style="margin: 0 0 4px; font-weight: 700; color: #E60012;">📅 お申し込みいただいた回</p>
          <p style="margin: 0 0 8px; font-size: 18px; font-weight: 700;">${eventDateFullJa}</p>
          <p style="margin: 0; font-size: 13px; color: #666;">${escapeHtml(eventTitle)}</p>
        </div>

        <p style="margin-top: 16px;">
          今後の運営の参考にさせていただきたく、<strong>2分程度のアンケート</strong>にご協力をお願いいたします。<br />
          全6問です。回答は匿名でも送信できます。
        </p>

        <p style="margin-top: 20px; text-align: center;">
          <a href="${surveyUrl}"
             style="display: inline-block; background: #E60012; color: #fff; font-weight: 700; padding: 16px 28px; border-radius: 8px; text-decoration: none;">
            アンケートに回答する →
          </a>
        </p>
        <p style="margin-top: 8px; font-size: 13px; color: #666; text-align: center; word-break: break-all;">
          うまく開かない場合はこちら: <a href="${surveyUrl}" style="color: #E60012;">${surveyUrl}</a>
        </p>

        <p style="margin-top: 20px; font-size: 12px; color: #999;">
          KAMO FUNDING — 共犯者を集め、夢を叶える場所<br />
          ${siteOrigin()}/
        </p>
      </div>
    </div>
  `;
}

export async function sendSurveyInviteEmail(
  name: string,
  email: string,
  eventTitle: string,
  eventDateFullJa: string,
  surveyUrl: string
): Promise<EmailResult> {
  return sendEmail(
    email,
    SURVEY_INVITE_SUBJECT,
    surveyInviteHtml({ name, eventTitle, eventDateFullJa, surveyUrl })
  );
}

// ===== トップページ（LP）相談フォーム — LP仕様書 v1.1 §10 =====
//
// 位置づけ:
//  - 主要CV。①挑戦者（FV・最終CTA・追従CTA）と④出展企業（暫定）がここに集まる。
//  - 2通セットで送る: 申込者への**サンキューメール**（即時）＋ 営業への**アラート**。
//  - 営業アラートの宛先は既存の resolveAdminNotifyEmails() に合わせる
//    （env ADMIN_NOTIFY_EMAIL 優先・未設定なら info@local-creation.com）。
//  - 文面は仮置き。t ikuさんの確認後にこの関数の中だけを差し替える
//    （PMが文面を持ち帰るので、HTMLは送信処理と分離しておく）。

export interface ConsultMailInput {
  name: string;
  email: string;
  phone: string;
  category: string;
  summary: string;
  /** どのカードから来たか（1〜4）。未指定は null */
  entrance: number | null;
  /** 流入元（既定 'top-lp'） */
  source: string;
}

const CONSULT_CONFIRMATION_SUBJECT = `【KAMOファンディング】無料個別診断（${CONSULT_MINUTES}分）のお申し込みを受け付けました`;

function consultSummaryHtml(summary: string): string {
  return escapeHtml(summary).replace(/\r?\n/g, '<br />');
}

/** 申込者への自動返信（サンキューメール）本文 */
export function consultConfirmationHtml(input: ConsultMailInput): string {
  return `
    <div style="font-family:'Noto Sans JP',sans-serif;line-height:1.75;color:#1c1f26;font-size:15px;">
      <p>${escapeHtml(input.name)} 様</p>
      <p>このたびはKAMOファンディングの無料診断にお申し込みいただき、ありがとうございます。<br />
      下記の内容で受け付けました。担当者より、最短24時間以内にご連絡します。</p>

      <div style="margin:20px 0;padding:16px;background:#eef3ff;border-radius:10px;">
        <p style="margin:0 0 6px;">相談区分：<strong>${escapeHtml(input.category)}</strong></p>
        <p style="margin:0;">ご相談内容：<br />${consultSummaryHtml(input.summary)}</p>
      </div>

      <p>本メールに心当たりがない場合は、お手数ですがこのメールを破棄してください。</p>
      <p style="margin-top:24px;">—<br />KAMOファンディング</p>
    </div>
  `;
}

/** 申込者への自動返信を送る。例外は投げない */
export async function sendConsultConfirmationEmail(input: ConsultMailInput): Promise<EmailResult> {
  try {
    return await sendEmail(input.email, CONSULT_CONFIRMATION_SUBJECT, consultConfirmationHtml(input));
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e);
    console.error('LP相談の自動返信メール送信に失敗:', error);
    return { success: false, error };
  }
}

/** 営業アラートの件名（相談区分と氏名で仕分けできるようにする） */
export function consultAdminNotificationSubject(input: ConsultMailInput): string {
  return `【LP相談】${input.category}｜${input.name} 様`;
}

/**
 * 営業アラート本文。
 * 🔴 申込者の入力をそのまま載せる。ここに載せるのはフォームの入力だけ
 *    （決済・口座情報などは扱わない＝このフォームには存在しない）。
 */
export function consultAdminNotificationHtml(input: ConsultMailInput, receivedAt: string): string {
  return `
    <div style="font-family:'Noto Sans JP',sans-serif;line-height:1.75;color:#1c1f26;font-size:15px;">
      <p style="margin:0 0 12px;font-weight:700;">トップページの相談フォームから申し込みがありました。</p>
      <table style="border-collapse:collapse;font-size:14px;">
        <tr><th style="text-align:left;padding:4px 16px 4px 0;">氏名</th><td>${escapeHtml(input.name)}</td></tr>
        <tr><th style="text-align:left;padding:4px 16px 4px 0;">メール</th><td>${escapeHtml(input.email)}</td></tr>
        <tr><th style="text-align:left;padding:4px 16px 4px 0;">電話</th><td>${input.phone ? escapeHtml(input.phone) : '（未入力）'}</td></tr>
        <tr><th style="text-align:left;padding:4px 16px 4px 0;">相談区分</th><td>${escapeHtml(input.category)}</td></tr>
        <tr><th style="text-align:left;padding:4px 16px 4px 0;">流入</th><td>${escapeHtml(input.source)}${input.entrance ? `（カード${input.entrance}）` : ''}</td></tr>
        <tr><th style="text-align:left;padding:4px 16px 4px 0;">受信</th><td>${escapeHtml(receivedAt)}</td></tr>
      </table>
      <div style="margin:16px 0;padding:16px;background:#f3f5f9;border-radius:10px;">
        ${consultSummaryHtml(input.summary)}
      </div>
    </div>
  `;
}

/** 営業アラートを送る。宛先は既存の正規化を通す。例外は投げない */
export async function sendConsultAdminNotification(
  input: ConsultMailInput,
  receivedAt: string
): Promise<EmailResult> {
  try {
    return await sendEmail(
      resolveAdminNotifyEmails(),
      consultAdminNotificationSubject(input),
      consultAdminNotificationHtml(input, receivedAt)
    );
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e);
    console.error('LP相談の営業アラート送信に失敗:', error);
    return { success: false, error };
  }
}

// ===== 無料個別診断45分の予約前アンケート（/consult） — 2026-11-24 t iku指示 =====
//
// 位置づけ:
//  - 予約スケジュールを入れる**前に**アンケートを受け取る入り口。
//    2026-12-04 t iku指示で必須を「お名前・メールアドレス・カテゴリー」の3つに絞り、
//    企画・希望金額・その他の相談事項・年齢・性別は任意にした（未入力でも送れる）。
//  - 申込者には**予約カレンダーのURLを本文に載せた**サンキューを送る
//    （画面を閉じても、あとからメールから予約できるようにするため）。
//  - 社内アラートは相談前に内容を把握できるよう、入力された項目をすべて載せる。
//    🔴 任意項目は「未入力」と明記する（空欄と未回答を取り違えない）。

export interface ConsultBookingMailInput {
  name: string;
  /** 任意（未入力は空文字） */
  gender: string;
  /** これから挑戦したい／実施中（実施中は無料診断の対象外＝有償のご案内） */
  status: string;
  /** 任意（未入力は null） */
  age: number | null;
  email: string;
  /** 挑戦したいことのカテゴリー（必須） */
  category: string;
  /** 任意（未入力は空文字） */
  idea: string;
  /** 任意（未入力は空文字） */
  amount: string;
  /** 任意：その他の相談事項（未入力は空文字） */
  other: string;
  source: string;
}

const CONSULT_BOOKING_CONFIRMATION_SUBJECT =
  `【KAMOファンディング】無料個別診断（${CONSULT_MINUTES}分）のお申し込みを受け付けました（予約カレンダーのご案内）`;

function consultBookingIdeaHtml(idea: string): string {
  return escapeHtml(idea).replace(/\r?\n/g, '<br />');
}

/** 任意項目の表示。未入力は「（未入力）」と出して、空欄と区別する */
function consultBookingOptional(value: string): string {
  const v = value.trim();
  return v ? escapeHtml(v) : '<span style="color:#888;">（未入力）</span>';
}

/** 申込者への自動返信（サンキュー＋予約カレンダーの案内） */
export function consultBookingConfirmationHtml(input: ConsultBookingMailInput): string {
  const optionalLines = [
    input.idea.trim()
      ? `<p style="margin:0 0 6px;">現在考えている企画やアイデア：<br />${consultBookingIdeaHtml(input.idea)}</p>`
      : '',
    input.amount.trim()
      ? `<p style="margin:0 0 6px;">希望する調達金額：<strong>${escapeHtml(input.amount)}</strong></p>`
      : '',
    input.other.trim()
      ? `<p style="margin:0;">その他の相談事項：<br />${consultBookingIdeaHtml(input.other)}</p>`
      : '',
  ].join('');

  return `
    <div style="font-family:'Noto Sans JP',sans-serif;line-height:1.75;color:#1c1f26;font-size:15px;">
      <p>${escapeHtml(input.name)} 様</p>
      <p>このたびはKAMOファンディングの無料個別診断45分にお申し込みいただき、ありがとうございます。<br />
      下記の内容で受け付けました。</p>

      <div style="margin:20px 0;padding:16px;background:#f3f5f9;border-radius:10px;">
        <p style="margin:0 0 6px;">挑戦したいことのカテゴリー：<strong>${escapeHtml(input.category)}</strong></p>
        ${optionalLines}
        ${optionalLines ? '' : '<p style="margin:0;color:#888;">（企画・希望金額・その他のご記入はありません）</p>'}
      </div>

      ${input.status === CONSULT_PAID_STATUS
        ? `<div style="margin:20px 0;padding:16px;background:#FFF5F5;border-left:4px solid #E60012;border-radius:8px;">
             <p style="margin:0;font-weight:700;color:#B8000E;">実施中の方は有償のご相談となります。</p>
             <p style="margin:6px 0 0;font-size:14px;">無料診断の予約カレンダーはご案内しておりません。担当者より、ご相談の内容と費用をご連絡します。</p>
           </div>`
        : `<p style="margin-top:24px;font-weight:700;">つづいて、ご希望の日時をお選びください（オンライン${CONSULT_MINUTES}分・無料）。</p>
           <p style="margin-top:12px;text-align:center;">
             <a href="${CONSULT_CALENDAR_URL}"
                style="display:inline-block;background:#E60012;color:#fff;font-weight:700;padding:16px 28px;border-radius:8px;text-decoration:none;">
               予約カレンダーを開く →
             </a>
           </p>
           <p style="margin-top:8px;font-size:13px;color:#666;text-align:center;word-break:break-all;">
             うまく開かない場合はこちら: <a href="${CONSULT_CALENDAR_URL}" style="color:#E60012;">${CONSULT_CALENDAR_URL}</a>
           </p>`}

      <p style="margin-top:20px;">本メールに心当たりがない場合は、お手数ですがこのメールを破棄してください。</p>
      <p style="margin-top:24px;">—<br />KAMOファンディング</p>
    </div>
  `;
}

/** 申込者への自動返信を送る。例外は投げない */
export async function sendConsultBookingConfirmationEmail(
  input: ConsultBookingMailInput
): Promise<EmailResult> {
  try {
    return await sendEmail(
      input.email,
      CONSULT_BOOKING_CONFIRMATION_SUBJECT,
      consultBookingConfirmationHtml(input)
    );
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e);
    console.error('無料個別診断のアンケートの自動返信メール送信に失敗:', error);
    return { success: false, error };
  }
}

/** 社内アラートの件名（カテゴリーで仕分けできるようにする） */
export function consultBookingAdminNotificationSubject(input: ConsultBookingMailInput): string {
  const paid = input.status === CONSULT_PAID_STATUS ? '【実施中・有償】' : '';
  return `【無料個別診断45分】${paid}${input.name} 様（${input.category}）`;
}

/** 社内アラート本文。入力された項目をすべて載せる（任意項目は未入力を明記） */
export function consultBookingAdminNotificationHtml(
  input: ConsultBookingMailInput,
  receivedAt: string
): string {
  return `
    <div style="font-family:'Noto Sans JP',sans-serif;line-height:1.75;color:#1c1f26;font-size:15px;">
      <p style="margin:0 0 12px;font-weight:700;">無料個別診断45分の予約前アンケートが送信されました。</p>
      <table style="border-collapse:collapse;font-size:14px;">
        <tr><th style="text-align:left;padding:4px 16px 4px 0;">氏名</th><td>${escapeHtml(input.name)}</td></tr>
        <tr><th style="text-align:left;padding:4px 16px 4px 0;">メール</th><td>${escapeHtml(input.email)}</td></tr>
        <tr><th style="text-align:left;padding:4px 16px 4px 0;">カテゴリー</th><td><strong>${escapeHtml(input.category)}</strong></td></tr>
        <tr><th style="text-align:left;padding:4px 16px 4px 0;">現在の状況</th><td><strong>${escapeHtml(input.status)}</strong>${input.status === CONSULT_PAID_STATUS ? '（無料診断の対象外・有償のご案内）' : ''}</td></tr>
        <tr><th style="text-align:left;padding:4px 16px 4px 0;">性別</th><td>${consultBookingOptional(input.gender)}</td></tr>
        <tr><th style="text-align:left;padding:4px 16px 4px 0;">年齢</th><td>${input.age === null ? '<span style="color:#888;">（未入力）</span>' : `${input.age}歳`}</td></tr>
        <tr><th style="text-align:left;padding:4px 16px 4px 0;">希望金額</th><td>${consultBookingOptional(input.amount)}</td></tr>
        <tr><th style="text-align:left;padding:4px 16px 4px 0;">流入</th><td>${escapeHtml(input.source)}</td></tr>
        <tr><th style="text-align:left;padding:4px 16px 4px 0;">受信</th><td>${escapeHtml(receivedAt)}</td></tr>
      </table>

      ${input.idea.trim()
        ? `<div style="margin:16px 0;padding:16px;background:#f3f5f9;border-radius:10px;">
             <p style="margin:0;font-weight:700;">現在考えている企画やアイデア</p>
             <p style="margin:6px 0 0;">${consultBookingIdeaHtml(input.idea)}</p>
           </div>`
        : ''}
      ${input.other.trim()
        ? `<div style="margin:16px 0;padding:16px;background:#f3f5f9;border-radius:10px;">
             <p style="margin:0;font-weight:700;">その他の相談事項</p>
             <p style="margin:6px 0 0;">${consultBookingIdeaHtml(input.other)}</p>
           </div>`
        : ''}
      ${!input.idea.trim() && !input.other.trim()
        ? '<p style="margin:16px 0;font-size:13px;color:#888;">（企画・その他の相談事項の記入はありません）</p>'
        : ''}
      <p style="margin:0;font-size:12px;color:#666;">※予約カレンダーは申込者への自動返信メールに記載しています。</p>
    </div>
  `;
}

/** 社内アラートを送る。宛先は既存の正規化を通す。例外は投げない */
export async function sendConsultBookingAdminNotification(
  input: ConsultBookingMailInput,
  receivedAt: string
): Promise<EmailResult> {
  try {
    return await sendEmail(
      resolveAdminNotifyEmails(),
      consultBookingAdminNotificationSubject(input),
      consultBookingAdminNotificationHtml(input, receivedAt)
    );
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e);
    console.error('無料個別診断のアンケートの社内アラート送信に失敗:', error);
    return { success: false, error };
  }
}

// ===== 質問・問い合わせ・取材依頼（/contact） — 2026-11-25 t iku指示 =====
//
// 位置づけ:
//  - サイトに問い合わせの受け口が無かったため新設（従来は特商法表記に
//    メールアドレスがあるだけ）。
//  - 申込者には**受付番号代わりの控えメール**を返し、社内には用件区分つきで通知する。
//  - 取材依頼は件名の接頭辞で仕分けできるようにする（見落とし防止）。

export interface ContactMailInput {
  kind: string;
  name: string;
  organization: string;
  email: string;
  phone: string;
  message: string;
  /** 紹介を希望するメンター名（/contact?topic=mentor のときだけ） */
  mentors?: string[];
  /** selected=名前を選んだ／none=選ばずに相談する */
  mentorMode?: 'selected' | 'none';
  /** 2026-12-07: 該当する方のチェック */
  wantsAdvisor?: boolean;
  wantsMentor?: boolean;
}

/** メール本文に載せる希望メンターの値。topic=mentor 以外では空文字 */
function contactMentorsValue(input: ContactMailInput): string {
  if (!input.mentorMode) return '';
  if (input.mentorMode === 'none' || !input.mentors || input.mentors.length === 0) {
    return '指定なし（担当よりご提案します）';
  }
  return escapeHtml(formatMentorList(input.mentors));
}

function contactMessageHtml(message: string): string {
  return escapeHtml(message).replace(/\r?\n/g, '<br />');
}

/** 取材依頼かどうか（件名の接頭辞を分けるためだけに使う） */
function isPressKind(kind: string): boolean {
  return kind.includes('取材');
}

const CONTACT_CONFIRMATION_SUBJECT = '【KAMOファンディング】お問い合わせを受け付けました';

/** 申込者への自動返信（控えメール）本文 */
export function contactConfirmationHtml(input: ContactMailInput): string {
  return `
    <div style="font-family:'Noto Sans JP',sans-serif;line-height:1.75;color:#1c1f26;font-size:15px;">
      <p>${escapeHtml(input.name)} 様</p>
      <p>このたびはKAMOファンディングへお問い合わせいただき、ありがとうございます。<br />
      下記の内容で受け付けました。内容を確認のうえ、原則として2営業日以内にご返信します。</p>

      <div style="margin:20px 0;padding:16px;background:#f3f5f9;border-radius:10px;">
        <p style="margin:0 0 6px;">お問い合わせの種類：<strong>${escapeHtml(input.kind)}</strong></p>
        ${contactMentorsValue(input) ? `<p style="margin:0 0 6px;">希望メンター：${contactMentorsValue(input)}</p>` : ''}
        <p style="margin:0;">お問い合わせ内容：<br />${contactMessageHtml(input.message)}</p>
      </div>

      <p>お急ぎの場合は、このメールに返信いただくか、下記までご連絡ください。<br />
      info@local-creation.com</p>

      <p>本メールに心当たりがない場合は、お手数ですがこのメールを破棄してください。</p>
      <p style="margin-top:24px;">—<br />KAMOファンディング</p>
    </div>
  `;
}

/** 申込者への自動返信を送る。例外は投げない */
export async function sendContactConfirmationEmail(input: ContactMailInput): Promise<EmailResult> {
  try {
    return await sendEmail(input.email, CONTACT_CONFIRMATION_SUBJECT, contactConfirmationHtml(input));
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e);
    console.error('お問い合わせの控えメール送信に失敗:', error);
    return { success: false, error };
  }
}

/** 社内アラートの件名（取材依頼は先頭に【取材依頼】を付けて仕分ける） */
export function contactAdminNotificationSubject(input: ContactMailInput): string {
  const prefix = isPressKind(input.kind) ? '【取材依頼】' : '【お問い合わせ】';
  return `${prefix}${input.kind}｜${input.name} 様`;
}

/** 社内アラート本文。申込者の入力をそのまま載せる */
export function contactAdminNotificationHtml(input: ContactMailInput, receivedAt: string): string {
  return `
    <div style="font-family:'Noto Sans JP',sans-serif;line-height:1.75;color:#1c1f26;font-size:15px;">
      <p style="margin:0 0 12px;font-weight:700;">サイトのお問い合わせフォームから送信がありました。</p>
      <table style="border-collapse:collapse;font-size:14px;">
        <tr><th style="text-align:left;padding:4px 16px 4px 0;">種類</th><td><strong>${escapeHtml(input.kind)}</strong></td></tr>
        ${contactMentorsValue(input) ? `<tr><th style="text-align:left;padding:4px 16px 4px 0;">希望メンター</th><td>${contactMentorsValue(input)}</td></tr>` : ''}
        ${input.wantsAdvisor || input.wantsMentor ? `<tr><th style="text-align:left;padding:4px 16px 4px 0;">該当</th><td>${[input.wantsAdvisor ? 'アドバイザーに応募' : '', input.wantsMentor ? 'メンターに立候補' : ''].filter(Boolean).join('／')}</td></tr>` : ''}
        <tr><th style="text-align:left;padding:4px 16px 4px 0;">氏名</th><td>${escapeHtml(input.name)}</td></tr>
        <tr><th style="text-align:left;padding:4px 16px 4px 0;">会社・媒体</th><td>${input.organization ? escapeHtml(input.organization) : '（未入力）'}</td></tr>
        <tr><th style="text-align:left;padding:4px 16px 4px 0;">メール</th><td>${escapeHtml(input.email)}</td></tr>
        <tr><th style="text-align:left;padding:4px 16px 4px 0;">電話</th><td>${input.phone ? escapeHtml(input.phone) : '（未入力）'}</td></tr>
        <tr><th style="text-align:left;padding:4px 16px 4px 0;">受信</th><td>${escapeHtml(receivedAt)}</td></tr>
      </table>
      <div style="margin:16px 0;padding:16px;background:#f3f5f9;border-radius:10px;">
        ${contactMessageHtml(input.message)}
      </div>
      <p style="margin:0;font-size:12px;color:#666;">※返信はこのメールへの返信、または申込者のメールアドレス宛てに送ってください。</p>
    </div>
  `;
}

/** 社内アラートを送る。宛先は既存の正規化を通す。例外は投げない */
export async function sendContactAdminNotification(
  input: ContactMailInput,
  receivedAt: string
): Promise<EmailResult> {
  try {
    return await sendEmail(
      resolveAdminNotifyEmails(),
      contactAdminNotificationSubject(input),
      contactAdminNotificationHtml(input, receivedAt)
    );
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e);
    console.error('お問い合わせの社内アラート送信に失敗:', error);
    return { success: false, error };
  }
}

/**
 * 管理画面の「相談（/consult）」から送る案内メール（2026-12-07 t iku 依頼）。
 *
 * 🔴 文面は src/lib/consult-mail.ts の7テンプレート（案内4・リマインド2・未予約フォロー1）。
 *    宛先・氏名は**サーバーがDBから引く**（クライアントから本文や宛先を受け取らない＝改ざん防止）。
 * 🔴 リマインドの日時は params.appointment で受け取る（DBの予約が正。画面の値は使わない）。
 * 🔴 人が画面で押したときだけ送る。読み込み時に自動送信しない・一括送信もしない。
 * 例外は投げない（呼び出し側がエラーをそのまま画面に返せるように成否を返す）。
 */
export async function sendConsultMail(params: {
  to: string;
  name: string;
  templateId: ConsultMailTemplateId;
  extraNote?: string | null;
  appointment?: { startAt: string | null; minutes?: number };
}): Promise<EmailResult & { subject?: string }> {
  try {
    const content = buildConsultMail(params.templateId, {
      name: params.name,
      extraNote: params.extraNote,
      appointment: params.appointment,
    });
    const result = await sendEmail(params.to, content.subject, content.html, {
      text: content.text,
    });
    return { ...result, subject: content.subject };
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e);
    console.error('相談の案内メール送信に失敗:', error);
    return { success: false, error };
  }
}

// ===== クラウドファンディングアドバイザー養成講座 第1期（/advisor-training） =====
//
// 位置づけ:
//  - 2026-12-13 t iku 指示で新設した募集ページの申し込み受け付け。
//  - 2通セットで送る: 申込者への**控えメール**（即時）＋ 社内向け**アラート**。
//  - 決済が未確定のあいだは、控えメールに「決済のご案内を追って送る」旨を必ず書く
//    （文言は advisor-training-content.ts の advisorPaymentNextStep() が正）。
//  - DBは用意しない（/contact と同じ理由: テーブル未作成のまま本番で受けられなくなる
//    リスクを避ける）。控えメール＋社内アラートの2系統で完結させる。

export interface AdvisorTrainingMailInput {
  name: string;
  email: string;
  phone: string;
  company: string;
  situation: string;
  reason: string;
  /** お支払い方法（2026-12-13 確定：card = カード一括／bank = 銀行振込） */
  paymentMethod: AdvisorPaymentMethod;
}

/**
 * 控えメールの「お支払いのご案内」ブロック。
 *
 * 🔴 振込先の口座は、ページではなく**この控えメールにだけ**載せる（いたずら・誤振込の防止。
 *    2026-12-13 指示）。口座の実値はサーバー専用モジュール src/lib/advisor-bank-account.ts の1か所。
 *    未設定のあいだは「あらためて担当者から送る」と書き、存在しない口座を出さない。
 */
function advisorPaymentBlockHtml(method: AdvisorPaymentMethod): string {
  if (method === 'bank') {
    const rows = advisorBankAccountRows(ADVISOR_BANK_ACCOUNT);
    const dest =
      rows.length > 0
        ? `<table style="border-collapse:collapse;font-size:14px;margin:8px 0 0;">
          ${rows
            .map(
              row =>
                `<tr><th style="text-align:left;padding:4px 16px 4px 0;">${escapeHtml(row.label)}</th><td>${escapeHtml(row.value)}</td></tr>`
            )
            .join('')}
        </table>`
        : `<p style="margin:8px 0 0;">振込先は、あらためて担当者からメールでお送りします。</p>`;
    return `
      <p style="margin:0 0 6px;">お支払い方法：<strong>${advisorPaymentMethodLabel(method)}</strong></p>
      <p style="margin:0;">お振込先：</p>
      ${dest}
      <p style="margin:12px 0 6px;">${ADVISOR_BANK.payeeNote}</p>
      <p style="margin:0 0 6px;">お振込期限：<strong>${advisorTransferDeadline()}まで</strong>（お申し込みから${ADVISOR_BANK.deadlineDays}日以内）</p>
      <p style="margin:0 0 6px;">${ADVISOR_BANK.confirmNote}</p>
      <p style="margin:0;">${ADVISOR_BANK.unsettledNote}</p>`;
  }
  return `
    <p style="margin:0 0 6px;">お支払い方法：<strong>${advisorPaymentMethodLabel(method)}</strong></p>
    <p style="margin:0;">${advisorPaymentNextStep(method)}</p>`;
}

const ADVISOR_CONFIRMATION_SUBJECT = `【KAMOファンディング】${ADVISOR_COURSE.name} ${ADVISOR_COURSE.term}のお申し込みを受け付けました`;

function advisorReasonHtml(reason: string): string {
  if (!reason.trim()) return '（未入力）';
  return escapeHtml(reason).replace(/\r?\n/g, '<br />');
}

/** 申込者への控えメール本文 */
export function advisorTrainingConfirmationHtml(input: AdvisorTrainingMailInput): string {
  return `
    <div style="font-family:'Noto Sans JP',sans-serif;line-height:1.75;color:#1c1f26;font-size:15px;">
      <p>${escapeHtml(input.name)} 様</p>
      <p>このたびは「${ADVISOR_COURSE.name} ${ADVISOR_COURSE.term}」にお申し込みいただき、ありがとうございます。<br />
      下記の内容で受け付けました。</p>

      <div style="margin:20px 0;padding:16px;background:#eef3ff;border-radius:10px;">
        <p style="margin:0 0 6px;">受講料：<strong>${ADVISOR_FEE_TAX_LABEL}</strong></p>
        <p style="margin:0 0 6px;">開講：${ADVISOR_COURSE.startsOn}／期間 ${ADVISOR_COURSE.duration}／${ADVISOR_CAPACITY_LABEL}</p>
      </div>

      <div style="margin:20px 0;padding:16px;background:#FFFDF6;border:1px solid #E7D9A8;border-radius:10px;">
        <p style="margin:0 0 10px;font-weight:700;">お支払いのご案内</p>
        ${advisorPaymentBlockHtml(input.paymentMethod)}
        <p style="margin:12px 0 0;font-size:13px;color:#555;">${ADVISOR_RECEIPT_NOTE}</p>
      </div>

      <table style="border-collapse:collapse;font-size:14px;">
        <tr><th style="text-align:left;padding:4px 16px 4px 0;">氏名</th><td>${escapeHtml(input.name)}</td></tr>
        <tr><th style="text-align:left;padding:4px 16px 4px 0;">メール</th><td>${escapeHtml(input.email)}</td></tr>
        <tr><th style="text-align:left;padding:4px 16px 4px 0;">電話</th><td>${escapeHtml(input.phone)}</td></tr>
        <tr><th style="text-align:left;padding:4px 16px 4px 0;">会社名・屋号</th><td>${escapeHtml(input.company)}</td></tr>
        <tr><th style="text-align:left;padding:4px 16px 4px 0;">現在の状況</th><td>${escapeHtml(input.situation)}</td></tr>
        <tr><th style="text-align:left;padding:4px 16px 4px 0;">お支払い方法</th><td>${escapeHtml(advisorPaymentMethodLabel(input.paymentMethod))}</td></tr>
      </table>
      <p style="margin:12px 0 0;font-size:14px;">関わりたい理由：<br />${advisorReasonHtml(input.reason)}</p>

      <p style="margin-top:20px;font-size:13px;color:#555;">${NOTICE_NO_GUARANTEE}</p>
      <p>本メールに心当たりがない場合は、お手数ですがこのメールを破棄してください。</p>
      <p style="margin-top:24px;">—<br />KAMOファンディング</p>
    </div>
  `;
}

/** 申込者への控えメールを送る。例外は投げない */
export async function sendAdvisorTrainingConfirmationEmail(
  input: AdvisorTrainingMailInput
): Promise<EmailResult> {
  try {
    return await sendEmail(input.email, ADVISOR_CONFIRMATION_SUBJECT, advisorTrainingConfirmationHtml(input));
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e);
    console.error('養成講座の控えメール送信に失敗:', error);
    return { success: false, error };
  }
}

/** 社内アラートの件名 */
export function advisorTrainingAdminSubject(input: AdvisorTrainingMailInput): string {
  return `【養成講座 第1期】新規申込：${input.name} 様（${input.company}）`;
}

/** 社内アラート本文。申込者の入力をそのまま載せる */
export function advisorTrainingAdminHtml(input: AdvisorTrainingMailInput, receivedAt: string): string {
  return `
    <div style="font-family:'Noto Sans JP',sans-serif;line-height:1.75;color:#1c1f26;font-size:15px;">
      <p style="margin:0 0 12px;font-weight:700;">${ADVISOR_COURSE.name} ${ADVISOR_COURSE.term}の申し込みがありました。</p>
      <table style="border-collapse:collapse;font-size:14px;">
        <tr><th style="text-align:left;padding:4px 16px 4px 0;">氏名</th><td><strong>${escapeHtml(input.name)}</strong></td></tr>
        <tr><th style="text-align:left;padding:4px 16px 4px 0;">メール</th><td>${escapeHtml(input.email)}</td></tr>
        <tr><th style="text-align:left;padding:4px 16px 4px 0;">電話</th><td>${escapeHtml(input.phone)}</td></tr>
        <tr><th style="text-align:left;padding:4px 16px 4px 0;">会社名・屋号</th><td>${escapeHtml(input.company)}</td></tr>
        <tr><th style="text-align:left;padding:4px 16px 4px 0;">現在の状況</th><td>${escapeHtml(input.situation)}</td></tr>
        <tr><th style="text-align:left;padding:4px 16px 4px 0;">お支払い方法</th><td><strong>${escapeHtml(advisorPaymentMethodLabel(input.paymentMethod))}</strong>${
          input.paymentMethod === 'bank' ? '（入金待ち・期限は申込から5日以内）' : '（決済URLを送付）'
        }</td></tr>
        <tr><th style="text-align:left;padding:4px 16px 4px 0;">受信</th><td>${escapeHtml(receivedAt)}</td></tr>
      </table>
      ${
        input.paymentMethod === 'bank' && advisorBankAccountRows(ADVISOR_BANK_ACCOUNT).length === 0
          ? `<div style="margin:16px 0;padding:12px;background:#FDECEC;border:1px solid #E5A9A9;border-radius:8px;color:#8A1C1C;font-size:14px;">
        ⚠ 振込先が未設定のため、控えメールに口座を載せていません（環境変数 <code>ADVISOR_BANK_ACCOUNT_NUMBER</code> が空）。
        この申込者へは、担当者から口座をご連絡ください。
      </div>`
          : ''
      }
      <div style="margin:16px 0;padding:16px;background:#f3f5f9;border-radius:10px;">
        ${advisorReasonHtml(input.reason)}
      </div>
      <p style="margin:0;font-size:12px;color:#666;">※返信はこのメールへの返信、または申込者のメールアドレス宛てに送ってください。</p>
    </div>
  `;
}

/** 社内アラートを送る。宛先は既存の正規化を通す。例外は投げない */
export async function sendAdvisorTrainingAdminNotification(
  input: AdvisorTrainingMailInput,
  receivedAt: string
): Promise<EmailResult> {
  try {
    return await sendEmail(
      resolveAdminNotifyEmails(),
      advisorTrainingAdminSubject(input),
      advisorTrainingAdminHtml(input, receivedAt)
    );
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e);
    console.error('養成講座の社内アラート送信に失敗:', error);
    return { success: false, error };
  }
}
