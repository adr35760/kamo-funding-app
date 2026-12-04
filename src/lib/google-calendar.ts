import { createHash, createSign } from 'crypto';

/**
 * Googleカレンダーの予約を**読み取り専用**で取得する最小のクライアント。
 *
 * 🔴 絶対にやらないこと:
 *   - カレンダーへの書き込み・更新・削除（スコープも calendar.readonly だけ）
 *   - 鍵・トークン・秘密鍵をログやレスポンスに出す（ログに出してよいのは email だけ）
 *
 * 認証は**サービスアカウント**（t iku が発行して Vercel の環境変数に入れる）。
 *   GOOGLE_SA_JSON   … サービスアカウントの鍵JSON（JSON文字列そのまま、または base64）
 *   GOOGLE_CALENDAR_ID … 読むカレンダーのID（例: メールアドレス形式のID）
 *
 * 🔴 2つが揃っていないときは「未設定」として安全に止まる（例外を投げない）。
 *    cron は { skipped: 'no_credentials' } を返し、管理画面は「カレンダー未接続」を出す。
 *
 * 依存を増やさないため、JWT（RS256）は Node の crypto だけで組む
 * （既存のGA4まわりの方式に合わせ、外部SDKは使わない）。
 */

const TOKEN_ENDPOINT = 'https://oauth2.googleapis.com/token';
/** 読み取りだけ。このスコープ以外は要求しない */
const SCOPE = 'https://www.googleapis.com/auth/calendar.readonly';
/** アクセストークンの使い回し（Googleの有効期限は3600秒） */
const TOKEN_SAFETY_MS = 60 * 1000;

export interface ServiceAccount {
  client_email: string;
  private_key: string;
}

export interface CalendarEventTime {
  dateTime?: string;
  date?: string;
  timeZone?: string;
}

export interface CalendarEventAttendee {
  email?: string;
  displayName?: string;
  responseStatus?: string;
  resource?: boolean;
  organizer?: boolean;
  self?: boolean;
}

export interface CalendarEvent {
  id: string;
  status?: string;
  summary?: string;
  description?: string;
  start?: CalendarEventTime;
  end?: CalendarEventTime;
  attendees?: CalendarEventAttendee[];
  recurringEventId?: string;
}

interface CachedToken {
  accessToken: string;
  expiresAt: number;
}

let cachedToken: CachedToken | null = null;

/** サービスアカウントの鍵が env に揃っているか（鍵の中身は返さない） */
export function isCalendarConfigured(): boolean {
  return Boolean(
    (process.env.GOOGLE_SA_JSON || '').trim() && (process.env.GOOGLE_CALENDAR_ID || '').trim()
  );
}

/** 読むカレンダーのID（未設定なら null） */
export function getCalendarId(): string | null {
  const id = (process.env.GOOGLE_CALENDAR_ID || '').trim();
  return id || null;
}

/**
 * GOOGLE_SA_JSON を読む。
 * JSON文字列でも base64 でも受ける（コピペの仕方でどちらでも動くように）。
 * 🔴 失敗したときは**中身を出さない**（鍵がログに残る事故を防ぐ）。
 */
export function readServiceAccount(): ServiceAccount | null {
  const raw = (process.env.GOOGLE_SA_JSON || '').trim();
  if (!raw) return null;

  const candidates: string[] = [raw];
  // base64 で貼られた場合（"{" で始まらないときだけ試す）
  if (!raw.startsWith('{')) {
    try {
      candidates.push(Buffer.from(raw, 'base64').toString('utf8'));
    } catch {
      // 変換できなければ無視
    }
  }

  for (const text of candidates) {
    try {
      const parsed = JSON.parse(text) as { client_email?: unknown; private_key?: unknown };
      const clientEmail = typeof parsed.client_email === 'string' ? parsed.client_email.trim() : '';
      // env 経由だと改行が "\n" の2文字になっていることがあるので戻す
      const privateKey =
        typeof parsed.private_key === 'string'
          ? parsed.private_key.replace(/\\n/g, '\n').trim()
          : '';
      if (clientEmail && privateKey) return { client_email: clientEmail, private_key: privateKey };
    } catch {
      // 次の候補へ
    }
  }

  console.error('[google-calendar] GOOGLE_SA_JSON を読み取れませんでした（形式を確認してください）');
  return null;
}

function base64Url(input: string): string {
  return Buffer.from(input, 'utf8').toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** サービスアカウントJWT（RS256）を作る */
export function buildAssertion(sa: ServiceAccount, nowSeconds: number): string {
  const header = base64Url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claim = base64Url(
    JSON.stringify({
      iss: sa.client_email,
      scope: SCOPE,
      aud: TOKEN_ENDPOINT,
      iat: nowSeconds,
      exp: nowSeconds + 3600,
    })
  );
  const signingInput = `${header}.${claim}`;
  const signer = createSign('RSA-SHA256');
  signer.update(signingInput);
  signer.end();
  const signature = signer
    .sign(sa.private_key, 'base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
  return `${signingInput}.${signature}`;
}

/** アクセストークン（使い回す。失敗したら例外） */
export async function getAccessToken(): Promise<string> {
  const sa = readServiceAccount();
  if (!sa) throw new Error('GOOGLE_SA_JSON is not configured');

  if (cachedToken && cachedToken.expiresAt - TOKEN_SAFETY_MS > Date.now()) {
    return cachedToken.accessToken;
  }

  const nowSeconds = Math.floor(Date.now() / 1000);
  const assertion = buildAssertion(sa, nowSeconds);

  const res = await fetch(TOKEN_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }),
    cache: 'no-store',
  });

  if (!res.ok) {
    const body = await res.text().catch(() => '');
    // 🔴 鍵・assertion は出さない。Googleが返した理由だけ（原因切り分け用に短く）
    console.error(
      `[google-calendar] トークン取得に失敗（${res.status}）: ${truncate(body, 300)}`
    );
    throw new Error(`Google token request failed (${res.status})`);
  }

  const json = (await res.json()) as { access_token?: unknown; expires_in?: unknown };
  const accessToken = typeof json.access_token === 'string' ? json.access_token : '';
  if (!accessToken) throw new Error('Google token response did not include access_token');

  const expiresIn = Number(json.expires_in);
  cachedToken = {
    accessToken,
    expiresAt: Date.now() + (Number.isFinite(expiresIn) && expiresIn > 0 ? expiresIn * 1000 : 3500 * 1000),
  };
  return accessToken;
}

/** テスト用（トークンの使い回しを捨てる） */
export function clearTokenCache(): void {
  cachedToken = null;
}

export interface ListEventsParams {
  /** ISO8601（timeMin） */
  timeMin: string;
  /** ISO8601（timeMax） */
  timeMax: string;
  /** 1ページの最大件数（Googleの上限は2500） */
  maxResults?: number;
  /** 取得する最大ページ数（暴走よけ。既定4ページ=最大1万件） */
  maxPages?: number;
}

export interface ListEventsResult {
  events: CalendarEvent[];
  /** 取得したページ数 */
  pages: number;
  /** 上限ページ数に達して打ち切ったか */
  truncated: boolean;
}

/**
 * 予約（予定）を取得する。**GETのみ**。書き込みは一切しない。
 *
 * singleEvents=true で繰り返し予定を1件ずつに展開し、
 * showDeleted=true で**キャンセルされた予約も拾う**（status=cancelled）。
 */
export async function listCalendarEvents(params: ListEventsParams): Promise<ListEventsResult> {
  const calendarId = getCalendarId();
  if (!calendarId) throw new Error('GOOGLE_CALENDAR_ID is not configured');

  const token = await getAccessToken();
  const maxResults = Math.min(Math.max(params.maxResults ?? 2500, 1), 2500);
  const maxPages = Math.max(params.maxPages ?? 4, 1);

  const events: CalendarEvent[] = [];
  let pageToken: string | undefined;
  let pages = 0;

  for (let i = 0; i < maxPages; i++) {
    const url = new URL(
      `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events`
    );
    url.searchParams.set('singleEvents', 'true');
    url.searchParams.set('orderBy', 'startTime');
    url.searchParams.set('showDeleted', 'true');
    url.searchParams.set('maxResults', String(maxResults));
    url.searchParams.set('timeMin', params.timeMin);
    url.searchParams.set('timeMax', params.timeMax);
    if (pageToken) url.searchParams.set('pageToken', pageToken);

    const res = await fetch(url.toString(), {
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store',
    });
    pages++;

    if (!res.ok) {
      const body = await res.text().catch(() => '');
      console.error(
        `[google-calendar] events取得に失敗（${res.status}）: ${truncate(body, 300)}`
      );
      throw new Error(`Google calendar events request failed (${res.status})`);
    }

    const json = (await res.json()) as { items?: CalendarEvent[]; nextPageToken?: string };
    for (const item of json.items ?? []) {
      if (item && typeof item.id === 'string' && item.id) events.push(item);
    }

    if (!json.nextPageToken) {
      return { events, pages, truncated: false };
    }
    pageToken = json.nextPageToken;
  }

  return { events, pages, truncated: true };
}

/** 説明文のハッシュ（中身はDBに残さない） */
export function hashDescription(description: string | null | undefined): string | null {
  const text = (description ?? '').trim();
  if (!text) return null;
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

/** 予定の開始時刻（終日予定の date も拾う）。取れなければ null */
export function eventStartIso(event: CalendarEvent): string | null {
  const dt = event.start?.dateTime || event.start?.date;
  return normalizeIso(dt);
}

/** 予定の終了時刻 */
export function eventEndIso(event: CalendarEvent): string | null {
  const dt = event.end?.dateTime || event.end?.date;
  return normalizeIso(dt);
}

function normalizeIso(value: string | undefined): string | null {
  if (!value) return null;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString();
}

/**
 * 予定から参加者のメールを拾う（小文字・空白除去）。
 * 会議室などの資源（resource=true）は人ではないので除く。
 */
export function attendeeEmails(event: CalendarEvent): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const a of event.attendees ?? []) {
    if (a.resource) continue;
    const email = (a.email ?? '').toLowerCase().replace(/\s+/g, '');
    if (!email || !email.includes('@')) continue;
    if (seen.has(email)) continue;
    seen.add(email);
    out.push(email);
  }
  return out;
}

/**
 * Googleの status を DB の3値に寄せる。
 * confirmed / cancelled / tentative 以外（未設定）は confirmed として扱う。
 */
export function normalizeEventStatus(raw: string | undefined): 'confirmed' | 'cancelled' | 'tentative' {
  const s = (raw ?? '').toLowerCase();
  if (s === 'cancelled') return 'cancelled';
  if (s === 'tentative') return 'tentative';
  return 'confirmed';
}

function truncate(text: string, max: number): string {
  const t = text.replace(/\s+/g, ' ').trim();
  return t.length > max ? `${t.slice(0, max)}…` : t;
}
