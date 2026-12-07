import { cookies } from 'next/headers';
import { ADMIN_SESSION_COOKIE, verifyAdminSession } from '@/lib/admin-auth';

/**
 * 「誰が操作したか」を履歴に残すための名前を返す（2026-12-07 追加）。
 *
 * Googleログインなら許可メールアドレス、Basic認証なら「管理画面」。
 * 🔴 履歴の表示用。認証そのものは middleware が済ませている（ここでは判定しない）。
 */
export async function adminActor(): Promise<string> {
  try {
    const session = await verifyAdminSession(cookies().get(ADMIN_SESSION_COOKIE)?.value);
    return session?.email ?? '管理画面';
  } catch {
    return '管理画面';
  }
}
