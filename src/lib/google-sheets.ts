import { createSign } from 'crypto';
import { readServiceAccount } from '@/lib/google-calendar';

/**
 * Googleスプレッドシートの**読み取り専用**クライアント（2026-12-12 t iku依頼）。
 *
 * 用途は1つだけ: 「申込者」タブを読んで管理画面の相談一覧へ同期する
 * （`src/lib/consult-sheet-sync.ts`）。
 *
 * 🔴 絶対にやらないこと:
 *   - シートへの書き込み・更新・削除（スコープも spreadsheets.readonly だけ）
 *   - 鍵・トークンをログやレスポンスに出す（ログに出してよいのは短い理由だけ）
 *   - シートの中身（氏名・メール・企画内容＝個人情報）をログに出す
 *
 * 認証は既存のカレンダーと同じ**サービスアカウント**（`GOOGLE_SA_JSON`）。
 * カレンダーは calendar.readonly のトークンを使い回しているため、
 * **トークンのキャッシュはこのモジュールで別に持つ**（スコープが違う）。
 * JWT（RS256）は Node の crypto だけで組む（依存を増やさない）。
 */

const TOKEN_ENDPOINT = 'https://oauth2.googleapis.com/token';
/** 読み取りだけ。このスコープ以外は要求しない */
const SCOPE = 'https://www.googleapis.com/auth/spreadsheets.readonly';
const TOKEN_SAFETY_MS = 60 * 1000;
const SHEETS_API = 'https://sheets.googleapis.com/v4/spreadsheets';

/** t iku指定のスプレッドシート（「申込者」タブ）。env で差し替えられる */
export const DEFAULT_CONSULT_SHEET_ID = '1VfSVRMff0qxJKt41z5t7pPOpBrehhtOwXpGE-ezadqA';
export const CONSULT_SHEET_TAB = '申込者';
export const CONSULT_SHEET_GID = 150607125;

interface CachedToken {
  accessToken: string;
  expiresAt: number;
}

let cachedToken: CachedToken | null = null;

/** 鍵が env に揃っているか（中身は返さない） */
export function isSheetsConfigured(): boolean {
  return Boolean((process.env.GOOGLE_SA_JSON || '').trim());
}

export function getConsultSheetId(): string {
  const id = (process.env.CONSULT_SHEET_ID || '').trim();
  return id || DEFAULT_CONSULT_SHEET_ID;
}

/** 読み取る範囲。ヘッダー1行＋最大999行（今は22行） */
export function consultSheetRange(): string {
  return `'${CONSULT_SHEET_TAB}'!A1:Z1000`;
}

function base64Url(input: string): string {
  return Buffer.from(input, 'utf8')
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

function buildAssertion(clientEmail: string, privateKey: string, nowSeconds: number): string {
  const header = base64Url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claim = base64Url(
    JSON.stringify({
      iss: clientEmail,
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
    .sign(privateKey, 'base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
  return `${signingInput}.${signature}`;
}

async function getAccessToken(): Promise<string> {
  const sa = readServiceAccount();
  if (!sa) throw new SheetError('no_credentials', 'GOOGLE_SA_JSON を読み取れませんでした');

  if (cachedToken && cachedToken.expiresAt - TOKEN_SAFETY_MS > Date.now()) {
    return cachedToken.accessToken;
  }

  const nowSeconds = Math.floor(Date.now() / 1000);
  const assertion = buildAssertion(sa.client_email, sa.private_key, nowSeconds);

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
    // 🔴 鍵・assertion は出さない。Googleが返した理由だけ
    console.error(`[google-sheets] トークン取得に失敗（${res.status}）: ${truncate(body, 300)}`);
    throw new SheetError(
      'token_failed',
      res.status === 400 ? 'サービスアカウントの鍵でトークンを取得できませんでした' : `Googleトークン取得に失敗（${res.status}）`
    );
  }

  const json = (await res.json()) as { access_token?: unknown; expires_in?: unknown };
  const accessToken = typeof json.access_token === 'string' ? json.access_token : '';
  if (!accessToken) throw new SheetError('token_failed', 'トークン応答に access_token がありません');

  const expiresIn = Number(json.expires_in);
  cachedToken = {
    accessToken,
    expiresAt:
      Date.now() + (Number.isFinite(expiresIn) && expiresIn > 0 ? expiresIn * 1000 : 3500 * 1000),
  };
  return accessToken;
}

/** テスト用（トークンの使い回しを捨てる） */
export function clearSheetsTokenCache(): void {
  cachedToken = null;
}

/**
 * 同期の失敗理由。画面にそのまま出せる短い日本語と、機械判定用のコードを持つ。
 * 🔴 理由にシートの中身は入れない。
 */
export class SheetError extends Error {
  code:
    | 'no_credentials'
    | 'token_failed'
    | 'api_disabled'
    | 'not_shared'
    | 'not_found'
    | 'rate_limited'
    | 'http_error';
  /** Googleが返した短い理由（切り分け用。鍵・個人情報は含まない） */
  detail?: string;
  constructor(code: SheetError['code'], message: string, detail?: string) {
    super(message);
    this.name = 'SheetError';
    this.code = code;
    this.detail = detail;
  }
}

export interface ReadSheetResult {
  /** 1行目がヘッダー。空セルは空文字 */
  values: string[][];
  /** 実際に読んだ範囲（Googleの応答） */
  range: string;
}

/** シートの値を読む（GETのみ）。失敗は SheetError で返す */
export async function readSheetValues(
  range: string = consultSheetRange(),
  spreadsheetId: string = getConsultSheetId()
): Promise<ReadSheetResult> {
  const token = await getAccessToken();
  const url = `${SHEETS_API}/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(
    range
  )}?majorDimension=ROWS&valueRenderOption=FORMATTED_VALUE`;

  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
    cache: 'no-store',
  });

  if (!res.ok) {
    const body = await res.text().catch(() => '');
    console.error(`[google-sheets] values取得に失敗（${res.status}）: ${truncate(body, 300)}`);
    throw classifyError(res.status, body, spreadsheetId);
  }

  const json = (await res.json()) as { range?: unknown; values?: unknown };
  const values = Array.isArray(json.values)
    ? (json.values as unknown[][]).map((row) =>
        Array.isArray(row) ? row.map((cell) => (cell === null || cell === undefined ? '' : String(cell))) : []
      )
    : [];
  return { values, range: typeof json.range === 'string' ? json.range : range };
}

/**
 * 「申込者」タブを読む。
 *
 * 🔴 タブ名が変わっても動くように、読めなかったときだけ**シートID（gid）から名前を引き直して**
 *    1回だけ再試行する（t iku がタブ名を変えても同期が止まらない）。
 *    通常はAPI呼び出し1回で済む（毎朝のcronなので無駄な呼び出しを増やさない）。
 */
export async function readConsultSheetValues(
  spreadsheetId: string = getConsultSheetId()
): Promise<ReadSheetResult> {
  try {
    return await readSheetValues(consultSheetRange(), spreadsheetId);
  } catch (e) {
    // 範囲が解釈できない（＝タブ名が違う）以外はそのまま返す
    if (!(e instanceof SheetError) || e.code !== 'http_error') throw e;
    const title = await findSheetTitleById(spreadsheetId, CONSULT_SHEET_GID);
    if (!title || title === CONSULT_SHEET_TAB) throw e;
    console.warn('[google-sheets] 「申込者」タブが見つからないため、シートIDから名前を取得して再試行します');
    return readSheetValues(`'${title}'!A1:Z1000`, spreadsheetId);
  }
}

/** シートID（gid）からタブ名を引く（見つからなければ null） */
export async function findSheetTitleById(
  spreadsheetId: string,
  gid: number
): Promise<string | null> {
  try {
    const token = await getAccessToken();
    const url = `${SHEETS_API}/${encodeURIComponent(spreadsheetId)}?fields=sheets.properties(sheetId,title)`;
    const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' });
    if (!res.ok) return null;
    const json = (await res.json()) as {
      sheets?: { properties?: { sheetId?: number; title?: string } }[];
    };
    for (const sheet of json.sheets ?? []) {
      const props = sheet.properties;
      if (props && Number(props.sheetId) === gid && typeof props.title === 'string') return props.title;
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Googleの応答から「何をすれば直るか」を切り分ける。
 *   403 + API無効 → api_disabled（Cloud ConsoleでSheets APIを有効化）
 *   403 + 権限なし → not_shared（シートをサービスアカウントに閲覧者で共有）
 *   404           → not_shared か ID違い（共有していないと404が返る）
 */
function classifyError(status: number, body: string, spreadsheetId: string): SheetError {
  const text = body.toLowerCase();
  if (status === 429) {
    return new SheetError('rate_limited', 'Sheets APIの回数制限にかかりました。しばらくしてから再実行してください');
  }
  if (status === 403) {
    if (text.includes('has not been used in project') || text.includes('is disabled')) {
      // Googleの文言から**プロジェクト番号**を拾う（どのプロジェクトで有効化するか特定できるように）
      const project = body.match(/project\s+(\d{6,})/i)?.[1] ?? '';
      const where = project ? `プロジェクト番号 ${project} ` : '対象のプロジェクト';
      return new SheetError(
        'api_disabled',
        `Google Cloud の${where}で「Google Sheets API」が有効になっていません（APIとサービス → ライブラリ → Google Sheets API → 有効にする）`
      );
    }
    const sa = readServiceAccount()?.client_email ?? '';
    return new SheetError(
      'not_shared',
      sa
        ? `スプレッドシートがサービスアカウントに共有されていません（${sa} を閲覧者で共有してください）`
        : 'スプレッドシートがサービスアカウントに共有されていません（閲覧者で共有してください）',
      googleReason(body)
    );
  }
  if (status === 404) {
    return new SheetError(
      'not_shared',
      `スプレッドシートが見つかりません（ID: ${spreadsheetId.slice(0, 8)}…）。サービスアカウントへの閲覧者共有を確認してください`,
      googleReason(body)
    );
  }
  return new SheetError('http_error', `シートの読み取りに失敗しました（${status}）`, googleReason(body));
}

/** GoogleのエラーJSONから「status: message」だけを取り出す（切り分け用） */
function googleReason(body: string): string {
  try {
    const parsed = JSON.parse(body) as { error?: { status?: string; message?: string; code?: number } };
    const status = parsed.error?.status ?? '';
    const message = parsed.error?.message ?? '';
    const text = [status, message].filter(Boolean).join(': ');
    return truncate(text, 200);
  } catch {
    return truncate(body, 200);
  }
}

function truncate(text: string, max: number): string {
  const t = text.replace(/\s+/g, ' ').trim();
  return t.length > max ? `${t.slice(0, max)}…` : t;
}
