import { SITE_ORIGIN } from '@/lib/site-url';
import { CONSULT_CALENDAR_URL, CONSULT_MINUTES } from '@/lib/seminar-info-content';
import { REAL_SEMINAR, pendingLabel } from '@/lib/seminar-config';

/**
 * 管理画面「相談（/consult）」から送るメールの文面（2026-12-07 t iku 依頼）。
 *
 * 🔴 このファイルは**サーバーと画面の両方**から使う（純粋な関数だけ・外部SDKなし）。
 *    - サーバー（/api/admin/consult-bookings/[id]/email）… 宛先・件名・本文をここで組み立てる
 *    - 画面（ConsultBookingsPanel）… 送信前のプレビューをここで作る
 *    同じ関数を通すので、**プレビューと実際に送る文面が必ず一致**する。
 *    クライアントから宛先や本文全文を受け取らない（改ざん防止）。
 *
 * 🔴 金額・割引率・実績の数値は**新しく書かない**。
 *    セミナーの日時・会場・参加費は src/lib/seminar-config.ts の定数から取る
 *    （12/8 の回を推測で作り直さない。日程が変われば config を直せば追随する）。
 *
 * 🔴 ここに載せるのは「案内」だけ。請求・決済・個人情報の追記はしない。
 *    追記（extraNote）は運営が打った自由文で、2000文字まで・HTMLはエスケープする。
 */

export type ConsultMailTemplateId =
  | 'schedule'
  | 'seminar'
  | 'thanks'
  | 'materials'
  | 'reminder_day_before'
  | 'reminder_same_day'
  | 'followup_unbooked';

export const CONSULT_MAIL_TEMPLATE_IDS: ConsultMailTemplateId[] = [
  'schedule',
  'seminar',
  'thanks',
  'materials',
  'reminder_day_before',
  'reminder_same_day',
  'followup_unbooked',
];

/** 画面の選択肢をまとめる見出し（2026-12-07 追加分） */
export type ConsultMailTemplateGroup = '案内' | 'リマインド' | 'フォロー';

export interface ConsultMailTemplateMeta {
  id: ConsultMailTemplateId;
  /** 画面の選択肢に出す名前 */
  label: string;
  /** どんなときに使うかの1行 */
  description: string;
  group: ConsultMailTemplateGroup;
  /** 予約日時が要る（リマインド）／予約が無い人向け（未予約フォロー） */
  needsAppointment?: boolean;
  onlyWhenUnbooked?: boolean;
}

/** 画面の選択肢（この順に出す） */
export const CONSULT_MAIL_TEMPLATES: ConsultMailTemplateMeta[] = [
  {
    id: 'schedule',
    label: '日程案内',
    description: '無料相談の日程調整。カレンダーの予約リンクを案内します。',
    group: '案内',
  },
  {
    id: 'seminar',
    label: 'セミナー案内',
    description: '12/8 リアル回（セミナー＋懇親会）の日時・会場・参加費のご案内。',
    group: '案内',
  },
  {
    id: 'thanks',
    label: 'お礼・フォロー',
    description: '相談のあとのお礼と、次に進む一歩のご案内。',
    group: '案内',
  },
  {
    id: 'materials',
    label: '資料送付',
    description: 'ご案内資料の代わりに、サイトのページ（料金・事例・相談）をご案内。',
    group: '案内',
  },
  {
    id: 'reminder_day_before',
    label: 'リマインド（前日）',
    description: '予約日の前日に送る定型文。日時と当日のご案内を添えます。',
    group: 'リマインド',
    needsAppointment: true,
  },
  {
    id: 'reminder_same_day',
    label: 'リマインド（当日）',
    description: '予約日の当日に送る定型文。開始時刻と今日のご案内を添えます。',
    group: 'リマインド',
    needsAppointment: true,
  },
  {
    id: 'followup_unbooked',
    label: '未予約フォロー',
    description: '申し込んだがまだ予約が入っていない人へ、日程の再案内を送ります。',
    group: 'フォロー',
    onlyWhenUnbooked: true,
  },
];

export function isConsultMailTemplateId(value: unknown): value is ConsultMailTemplateId {
  return typeof value === 'string' && (CONSULT_MAIL_TEMPLATE_IDS as string[]).includes(value);
}

export function consultMailTemplateMeta(id: ConsultMailTemplateId): ConsultMailTemplateMeta {
  return CONSULT_MAIL_TEMPLATES.find(t => t.id === id) ?? CONSULT_MAIL_TEMPLATES[0];
}

/**
 * その行でこの文面を送れるか。
 * リマインドは予約日時が要り、未予約フォローは予約が無い人にだけ使う
 * （日時が入っていないのに「明日」と書いたメールを送らないため）。
 */
export function isConsultMailTemplateAllowed(
  id: ConsultMailTemplateId,
  hasAppointment: boolean
): boolean {
  const meta = consultMailTemplateMeta(id);
  if (meta.needsAppointment) return hasAppointment;
  if (meta.onlyWhenUnbooked) return !hasAppointment;
  return true;
}

/** 管理画面で「前回いつ送ったか」を出すための email_logs の template_type */
export function consultMailLogType(id: ConsultMailTemplateId): string {
  return `consult_${id}`;
}

export interface ConsultMailContent {
  subject: string;
  html: string;
  /** プレビュー用のテキスト版（メールにも text として添える） */
  text: string;
}

/* ------------------------------------------------------------------ */
/* 共通の部品                                                          */
/* ------------------------------------------------------------------ */

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** 本文に差し込む名前。空なら「ご担当者」 */
function safeName(name: string): string {
  const v = (name || '').trim();
  return v || 'ご担当者';
}

/** 追記（運営の自由文）を整える。空なら null */
function normalizeNote(note: string | null | undefined): string | null {
  const v = (note ?? '').trim();
  return v ? v : null;
}

function buttonHtml(url: string, label: string): string {
  return `
    <p style="margin:18px 0 10px;text-align:center;">
      <a href="${url}" style="display:inline-block;background:#E60012;color:#fff;font-weight:700;padding:14px 26px;border-radius:8px;text-decoration:none;">${label}</a>
    </p>
    <p style="margin:0 0 12px;font-size:12px;color:#666;text-align:center;word-break:break-all;">
      ボタンが開かない場合はこちら: <a href="${url}" style="color:#E60012;">${url}</a>
    </p>
  `;
}

/** 署名（既存の送信元 info@local-creation.com に合わせる） */
function signatureHtml(): string {
  return `
    <p style="margin-top:28px;font-size:13px;color:#666;line-height:1.9;">
      —<br />
      KAMOファンディング事務局<br />
      <a href="mailto:info@local-creation.com" style="color:#1A73E8;">info@local-creation.com</a><br />
      <a href="${SITE_ORIGIN}/" style="color:#1A73E8;">${SITE_ORIGIN}/</a>
    </p>
  `;
}

function signatureText(): string {
  return `--
KAMOファンディング事務局
info@local-creation.com
${SITE_ORIGIN}/`;
}

/** 追記ブロック（HTML） */
function noteHtml(note: string | null): string {
  if (!note) return '';
  return `
    <div style="margin:22px 0;padding:14px 16px;background:#FFFDF0;border:1px solid #F2E6B8;border-radius:8px;">
      <p style="margin:0 0 4px;font-size:12px;color:#8A6D1F;font-weight:700;">追記</p>
      <p style="margin:0;white-space:pre-wrap;">${escapeHtml(note).replace(/\r?\n/g, '<br />')}</p>
    </div>
  `;
}

/** 追記ブロック（テキスト） */
function noteText(note: string | null): string {
  return note ? `\n■ 追記\n${note}\n` : '';
}

function wrapHtml(inner: string, note: string | null): string {
  return `
    <div style="font-family:'Noto Sans JP',sans-serif;line-height:1.75;color:#1c1f26;font-size:15px;max-width:600px;margin:0 auto;padding:8px;">
      ${inner}
      ${noteHtml(note)}
      ${signatureHtml()}
    </div>
  `;
}

/** ISO日時（+09:00 付き）から「2026年12月8日（火）」を作る。曜日は計算する */
function fullDateJa(iso: string | undefined): string {
  const datePart = (iso || '').split('T')[0];
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(datePart);
  if (!m) return '';
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const weekday = ['日', '月', '火', '水', '木', '金', '土'][
    new Date(Date.UTC(year, month - 1, day)).getUTCDay()
  ];
  return `${year}年${month}月${day}日（${weekday}）`;
}

/**
 * ISO日時から、日本時間での「2026年12月8日（火）15:00」を作る。
 * 🔴 UTCのまま日付を切ると前日になる事故があるので、必ず Asia/Tokyo に直してから読む。
 *    読めない値は空文字を返す（推測で日付を書かない）。
 */
function dateTimeJa(iso: string | null | undefined): { date: string; time: string; full: string } {
  if (!iso) return { date: '', time: '', full: '' };
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return { date: '', time: '', full: '' };
  const parts = new Intl.DateTimeFormat('ja-JP', {
    timeZone: 'Asia/Tokyo',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    weekday: 'short',
  }).formatToParts(d);
  const get = (t: string) => parts.find(p => p.type === t)?.value ?? '';
  const date = `${get('year')}年${get('month')}月${get('day')}日（${get('weekday')}）`;
  const time = `${get('hour')}:${get('minute')}`;
  return { date, time, full: `${date} ${time}` };
}

/* ------------------------------------------------------------------ */
/* セミナー案内に出す情報（config の定数から作る）                     */
/* ------------------------------------------------------------------ */

interface SeminarFacts {
  roundLabel: string;
  dateFullJa: string;
  timeLines: string[];
  venue: string;
  priceLabel: string;
  priceNote: string;
  url: string;
}

function seminarFacts(): SeminarFacts {
  const session = REAL_SEMINAR.sessions[0];
  const round = session?.round ?? 1;
  const timeLines = [
    session?.receptionTimeLabel ?? '',
    session?.timeLabel ?? '',
    session?.partyTimeLabel ?? '',
  ].filter(Boolean);
  return {
    roundLabel: `第${round}回 ${REAL_SEMINAR.shortTitle}`,
    dateFullJa: fullDateJa(session?.isoDate),
    timeLines,
    venue: REAL_SEMINAR.venue?.seminar ?? '',
    priceLabel: pendingLabel(REAL_SEMINAR.price, ''),
    priceNote: REAL_SEMINAR.priceNote ?? '',
    url: `${SITE_ORIGIN}/seminar`,
  };
}

/* ------------------------------------------------------------------ */
/* 4つのテンプレート                                                    */
/* ------------------------------------------------------------------ */

const CALENDAR_URL = CONSULT_CALENDAR_URL;

function buildSchedule(note: string | null): ConsultMailContent {
  const subject = `【KAMOファンディング】無料相談（オンライン${CONSULT_MINUTES}分）の日程調整のご案内`;
  const html = wrapHtml(`
    <p>__NAME__ 様</p>
    <p>KAMOファンディング事務局です。<br />
    このたびは無料相談にお申し込みいただき、ありがとうございます。</p>
    <p>下記の予約カレンダーから、ご都合のよい日時をお選びください（オンライン${CONSULT_MINUTES}分・無料）。</p>
    ${buttonHtml(CALENDAR_URL, '予約カレンダーを開く →')}
    <p>ご希望の日時が合わないときは、このメールにご返信ください。こちらから候補をご案内します。</p>
  `, note);
  const text = `__NAME__ 様

KAMOファンディング事務局です。
このたびは無料相談にお申し込みいただき、ありがとうございます。

下記の予約カレンダーから、ご都合のよい日時をお選びください（オンライン${CONSULT_MINUTES}分・無料）。

${CALENDAR_URL}

うまく開かない場合は、上記のURLをブラウザに貼り付けてください。
ご希望の日時が合わないときは、このメールにご返信ください。こちらから候補をご案内します。
`;
  return { subject, html, text };
}

function buildSeminar(note: string | null): ConsultMailContent {
  const s = seminarFacts();
  const subject = `【ご案内／KAMOファンディング】${s.dateFullJa || s.roundLabel}${REAL_SEMINAR.shortTitle}のご案内`;
  const dateLine = s.dateFullJa ? `${s.dateFullJa}` : '';
  const timeLine = s.timeLines.join('／');
  const priceLine = s.priceLabel
    ? `${s.priceLabel}${s.priceNote ? `（${s.priceNote}）` : ''}`
    : '';

  const detailRows = [
    dateLine ? `<tr><th style="text-align:left;padding:4px 16px 4px 0;vertical-align:top;">日時</th><td>${escapeHtml(dateLine)}${timeLine ? `<br />${escapeHtml(timeLine)}` : ''}</td></tr>` : '',
    s.venue ? `<tr><th style="text-align:left;padding:4px 16px 4px 0;">会場</th><td>${escapeHtml(s.venue)}</td></tr>` : '',
    priceLine ? `<tr><th style="text-align:left;padding:4px 16px 4px 0;">参加費</th><td>${escapeHtml(priceLine)}</td></tr>` : '',
  ].join('');

  const html = wrapHtml(`
    <p>__NAME__ 様</p>
    <p>KAMOファンディング事務局です。<br />
    このたびはご相談にお申し込みいただき、ありがとうございます。<br />
    下記のリアル開催回のご案内です。</p>

    <div style="margin:20px 0;padding:16px;background:#FFF5F5;border:1px solid #FFD6D6;border-radius:10px;">
      <p style="margin:0 0 10px;font-weight:700;color:#E60012;font-size:16px;">${escapeHtml(s.roundLabel)}</p>
      <table style="border-collapse:collapse;font-size:14px;">${detailRows}</table>
    </div>

    <p>クラファンの実践セミナーに、クラファンサイト運営者との交流会と、鴨頭嘉人さんのリアル登壇が1日になった回です。</p>
    ${buttonHtml(s.url, '詳細・お申し込みへ →')}
    <p>ご都合が合わない場合は、このメールにご返信ください。個別相談でもご案内します。</p>
  `, note);

  const textLines = [
    '__NAME__ 様',
    '',
    'KAMOファンディング事務局です。',
    'このたびはご相談にお申し込みいただき、ありがとうございます。',
    '下記のリアル開催回のご案内です。',
    '',
    `■ ${s.roundLabel}`,
    dateLine ? `日時：${dateLine}` : '',
    timeLine ? `　${timeLine}` : '',
    s.venue ? `会場：${s.venue}` : '',
    priceLine ? `参加費：${priceLine}` : '',
    '',
    'クラファンの実践セミナーに、クラファンサイト運営者との交流会と、鴨頭嘉人さんのリアル登壇が1日になった回です。',
    '',
    '詳細・お申し込みはこちら：',
    s.url,
    '',
    'ご都合が合わない場合は、このメールにご返信ください。個別相談でもご案内します。',
    '',
  ];

  return { subject, html, text: textLines.join('\n') };
}

function buildThanks(note: string | null): ConsultMailContent {
  const subject = '【KAMOファンディング】本日はご相談ありがとうございました';
  const html = wrapHtml(`
    <p>__NAME__ 様</p>
    <p>本日はお時間をいただき、ありがとうございました。</p>
    <p>お話しした内容をもとに、次に進める一歩を一緒に整理していければと思っています。</p>
    <ul style="padding-left:20px;">
      <li>企画のたたき台ができましたら、このメールにご返信ください。内容を拝見します。</li>
      <li>ご質問があれば、いつでもご連絡ください。</li>
      <li>次のご相談の日時は、下のカレンダーからもお選びいただけます。</li>
    </ul>
    ${buttonHtml(CALENDAR_URL, '次の相談の日時を選ぶ →')}
    <p>引き続き、よろしくお願いいたします。</p>
  `, note);
  const text = `__NAME__ 様

本日はお時間をいただき、ありがとうございました。

お話しした内容をもとに、次に進める一歩を一緒に整理していければと思っています。

・企画のたたき台ができましたら、このメールにご返信ください。内容を拝見します。
・ご質問があれば、いつでもご連絡ください。
・次のご相談の日時は、下のカレンダーからもお選びいただけます。

${CALENDAR_URL}

引き続き、よろしくお願いいたします。
`;
  return { subject, html, text };
}

function buildMaterials(note: string | null): ConsultMailContent {
  const menuUrl = `${SITE_ORIGIN}/menu`;
  const successUrl = `${SITE_ORIGIN}/success`;
  const seminarUrl = `${SITE_ORIGIN}/seminar-info`;

  const subject = '【KAMOファンディング】ご案内資料の送付';
  const html = wrapHtml(`
    <p>__NAME__ 様</p>
    <p>KAMOファンディング事務局です。<br />
    このたびはご相談にお申し込みいただき、ありがとうございます。<br />
    ご案内の資料として、サイトのページをご案内します（添付ファイルはありません）。</p>

    <div style="margin:20px 0;padding:16px;background:#f3f5f9;border-radius:10px;">
      <p style="margin:0 0 10px;"><strong>支援メニューと料金</strong><br />
        <a href="${menuUrl}" style="color:#1A73E8;word-break:break-all;">${menuUrl}</a></p>
      <p style="margin:0 0 10px;"><strong>支援したプロジェクトの事例</strong><br />
        <a href="${successUrl}" style="color:#1A73E8;word-break:break-all;">${successUrl}</a></p>
      <p style="margin:0;"><strong>説明会・個別相談のご案内</strong><br />
        <a href="${seminarUrl}" style="color:#1A73E8;word-break:break-all;">${seminarUrl}</a></p>
    </div>

    <p>ご不明な点があれば、このメールにご返信ください。</p>
  `, note);
  const text = `__NAME__ 様

KAMOファンディング事務局です。
このたびはご相談にお申し込みいただき、ありがとうございます。
ご案内の資料として、サイトのページをご案内します（添付ファイルはありません）。

■ 支援メニューと料金
${menuUrl}

■ 支援したプロジェクトの事例
${successUrl}

■ 説明会・個別相談のご案内
${seminarUrl}

ご不明な点があれば、このメールにご返信ください。
`;
  return { subject, html, text };
}

/* ------------------------------------------------------------------ */
/* リマインド・未予約フォロー（2026-12-07 t iku 依頼）                 */
/* ------------------------------------------------------------------ */

export interface ConsultAppointmentFacts {
  /** 予約日時（ISO）。カレンダーの実予約が正 */
  startAt: string | null;
  /** 予約の長さ（分）。未指定は45分 */
  minutes?: number;
}

/**
 * リマインドの文面。前日／当日で書き出しだけ変える。
 * 🔴 予約日時が読めないときは**日付を書かない**（推測で「明日」と言わない。
 *    呼び出し側は日時が無い行でこのテンプレートを選べないようにしている）。
 */
function buildReminder(
  note: string | null,
  appointment: ConsultAppointmentFacts | undefined,
  timing: 'day_before' | 'same_day'
): ConsultMailContent {
  const at = dateTimeJa(appointment?.startAt);
  const minutes = appointment?.minutes ?? CONSULT_MINUTES;
  const whenLine = at.full ? `${at.date} ${at.time}` : '';
  const subject =
    timing === 'day_before'
      ? `【KAMOファンディング】明日${at.time ? ` ${at.time}` : ''}からのご相談のご案内`
      : `【KAMOファンディング】本日${at.time ? ` ${at.time}` : ''}からのご相談のご案内`;

  const opening =
    timing === 'day_before'
      ? `明日、${whenLine}から、オンラインの無料相談（${minutes}分）をお願いしています。`
      : `本日、${whenLine}から、オンラインの無料相談（${minutes}分）をお願いしています。`;
  const closing =
    timing === 'day_before'
      ? 'ご都合が変わった場合は、このメールにご返信ください。別の日程をご案内します。'
      : 'ご都合が変わった場合は、このメールにご返信ください。別の日程をご案内します。';

  const html = wrapHtml(`
    <p>__NAME__ 様</p>
    <p>${escapeHtml(opening)}</p>
    <div style="margin:18px 0;padding:16px;background:#F4F8FF;border:1px solid #CCE0FF;border-radius:10px;">
      <p style="margin:0;font-size:16px;font-weight:700;color:#1A2332;">${escapeHtml(whenLine || '（日時はご予約時のご案内をご確認ください）')}</p>
      <p style="margin:6px 0 0;font-size:13px;color:#555;">オンライン（Zoom）・${minutes}分・無料</p>
    </div>
    <p>当日は、ご予約時に届くGoogleカレンダーのご案内にあるZoomリンクからご参加ください。<br />
    開始5分前までに、静かな場所でお待ちいただけますと助かります。</p>
    <p>事前に共有いただけると助かること</p>
    <ul style="padding-left:20px;">
      <li>今の状況（これから挑戦したい／すでに実施中）</li>
      <li>集めたい金額の目安</li>
      <li>相談したいこと</li>
    </ul>
    <p>${escapeHtml(closing)}</p>
  `, note);

  const text = `__NAME__ 様

${opening}

■ 日時
${whenLine || '（日時はご予約時のご案内をご確認ください）'}
オンライン（Zoom）・${minutes}分・無料

当日は、ご予約時に届くGoogleカレンダーのご案内にあるZoomリンクからご参加ください。
開始5分前までに、静かな場所でお待ちいただけますと助かります。

事前に共有いただけると助かること
・今の状況（これから挑戦したい／すでに実施中）
・集めたい金額の目安
・相談したいこと

${closing}
`;
  return { subject, html, text };
}

/** 申込だけで予約が入っていない人へのフォロー（日程の再案内） */
function buildUnbookedFollowUp(note: string | null): ConsultMailContent {
  const subject = '【KAMOファンディング】無料相談の日程がまだ決まっていません';
  const html = wrapHtml(`
    <p>__NAME__ 様</p>
    <p>KAMOファンディング事務局です。<br />
    先日は無料相談にお申し込みいただき、ありがとうございます。</p>
    <p>まだご都合のよい日時が決まっていないようです。<br />
    下記の予約カレンダーから、お好きな日時をお選びください（オンライン${CONSULT_MINUTES}分・無料）。</p>
    ${buttonHtml(CALENDAR_URL, '予約カレンダーを開く →')}
    <p>「まずは話だけ聞いてみたい」という段階でも大丈夫です。<br />
    ご希望の日時が合わないときは、このメールにご返信ください。こちらから候補をご案内します。</p>
  `, note);
  const text = `__NAME__ 様

KAMOファンディング事務局です。
先日は無料相談にお申し込みいただき、ありがとうございます。

まだご都合のよい日時が決まっていないようです。
下記の予約カレンダーから、お好きな日時をお選びください（オンライン${CONSULT_MINUTES}分・無料）。

${CALENDAR_URL}

「まずは話だけ聞いてみたい」という段階でも大丈夫です。
ご希望の日時が合わないときは、このメールにご返信ください。こちらから候補をご案内します。
`;
  return { subject, html, text };
}

/**
 * テンプレートを組み立てる。
 *
 * @param templateId 7つのどれか
 * @param params.name 相談者の氏名（DBの値）
 * @param params.extraNote 追記（運営の自由文・任意）
 * @param params.appointment 予約日時（リマインドで使う。サーバーがDBから渡す）
 */
export function buildConsultMail(
  templateId: ConsultMailTemplateId,
  params: {
    name: string;
    extraNote?: string | null;
    appointment?: ConsultAppointmentFacts;
  }
): ConsultMailContent {
  const note = normalizeNote(params.extraNote);
  const base =
    templateId === 'seminar'
      ? buildSeminar(note)
      : templateId === 'thanks'
        ? buildThanks(note)
        : templateId === 'materials'
          ? buildMaterials(note)
          : templateId === 'reminder_day_before'
            ? buildReminder(note, params.appointment, 'day_before')
            : templateId === 'reminder_same_day'
              ? buildReminder(note, params.appointment, 'same_day')
              : templateId === 'followup_unbooked'
                ? buildUnbookedFollowUp(note)
                : buildSchedule(note);

  const name = safeName(params.name);

  return {
    subject: base.subject,
    html: base.html.replace(/__NAME__/g, () => escapeHtml(name)),
    text: base.text.replace(/__NAME__/g, () => name) + noteText(note) + '\n' + signatureText() + '\n',
  };
}
