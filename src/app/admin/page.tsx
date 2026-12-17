'use client';

import { useState, useEffect } from 'react';
import GeneratedPageDoc, { generatedDocStyles, type GeneratedPageData } from '@/components/GeneratedPageDoc';
import ConsultBookingsPanel from '@/components/ConsultBookingsPanel';
import ConsultDashboardPanel from '@/components/ConsultDashboardPanel';
import {
  summarizeSurvey,
  buildSurveyCsv,
  formatJstDateTime,
  SURVEY_QUESTION_LABELS,
  type SurveyResponseRow,
  type Distribution,
} from '@/lib/survey-aggregate';

interface Event {
  finished?: boolean;
  id: string;
  title: string;
  type: string;
  pillar: number;
  event_date: string;
  location: string;
  capacity: number | null;
  status: string;
  streaming_url: string | null;
  streaming_platform: string | null;
}

interface Registration {
  id: string;
  event_id: string;
  name: string;
  email: string;
  company: string | null;
  referrer_source: string | null;
  challenge_description: string | null;
  status: string;
  created_at: string;
  /** 流入元（UTM）。マイグレーション未実行の環境では存在しない */
  utm_source?: string | null;
  utm_medium?: string | null;
  utm_campaign?: string | null;
  /** 紹介パートナー専用リンク（/r/<code>）経由の申込。列未追加の環境では存在しない */
  referral_code?: string | null;
  /**
   * 申込完了メールの送信状態（email_logs から導出）
   * 'sent' 送信成功 / 'failed' 送信失敗＝お客様に届いていない
   * 'unknown' 記録なし（この仕組み導入前の申込。未着とは断定できない）
   */
  confirmation_email_status?: 'sent' | 'failed' | 'unknown' | string;
  confirmation_email_error?: string | null;
  confirmation_email_at?: string | null;
}

interface Partner {
  id: string;
  name: string;
  email: string;
  partner_type: string | null;
  organization: string | null;
  referral_code: string | null;
  status: string | null;
  created_at: string;
  terms_agreed?: boolean | null;
  terms_agreed_at?: string | null;
  // 流入元（UTM）。migration-utm-partners-2026-09-27.sql 未実行の間は undefined になる
  utm_source?: string | null;
  utm_medium?: string | null;
  utm_campaign?: string | null;
}

interface Referral {
  id: string;
  partner_id: string;
  referred_contact_name: string | null;
  referred_company_name: string | null;
  referred_email: string | null;
  relationship?: string | null;
  status: string | null;
  notes: string | null;
  terms_agreed?: boolean | null;
  terms_agreed_at?: string | null;
  created_at: string;
  partners?: { name: string | null; email: string | null; referral_code: string | null } | null;
}

/** migration未適用時、notes に退避した「ご関係」「規約同意日時」を読み出す */
function extractFromNotes(notes: string | null | undefined, key: string): string {
  if (!notes) return '';
  const line = notes.split('\n').find(l => l.startsWith(`${key}:`));
  return line ? line.slice(key.length + 1).trim() : '';
}

const pillarLabels: Record<number, string> = {
  1: '説明会',
  2: 'オンラインセミナー',
  3: 'リアル懇親会',
  4: 'パートナー',
};

const typeLabels: Record<string, string> = {
  seminar: 'セミナー',
  info_session: '説明会',
  networking: '懇親会',
};

const partnerTypeLabels: Record<string, string> = {
  referral: '紹介パートナー',
  advisor: '認定アドバイザー',
  supporter: 'サポーター',
};

export default function AdminPage() {
  const [tab, setTab] = useState<
    | 'events'
    | 'registrations'
    | 'partners'
    | 'referrals'
    | 'referral-links'
    | 'ai'
    | 'listing'
    | 'survey'
    | 'consult'
    | 'dashboard'
  >('events');
  const [events, setEvents] = useState<Event[]>([]);
  const [registrations, setRegistrations] = useState<Registration[]>([]);
  const [partners, setPartners] = useState<Partner[]>([]);
  const [referrals, setReferrals] = useState<Referral[]>([]);
  const [loading, setLoading] = useState(true);
  const [deleting, setDeleting] = useState<string>('');
  const [showEventForm, setShowEventForm] = useState(false);
  const [selectedEventId, setSelectedEventId] = useState<string>('');
  /**
   * 申込者一覧の**取得結果**（表示件数0の理由を区別するために持つ）。
   *
   * なぜ必要か: 以前は「絞り込みで0件」「認証切れ」「取得失敗」のすべてが
   * 同じ「申込データがありません」になり、**データが消えたように読めた**。
   * 0件の理由を取り違えると復旧作業の判断まで誤るため、状態として分ける。
   *
   *  - 'ok'     … 取得成功（0件なら本当に0件）
   *  - 'auth'   … 401/403。Basic認証が切れている（ログインし直しで直る）
   *  - 'error'  … それ以外の失敗（ネットワーク・サーバーエラー）
   */
  const [regsFetchState, setRegsFetchState] = useState<'ok' | 'auth' | 'error'>('ok');
  // 一括削除用: チェックされた行の id 集合
  const [selectedRegIds, setSelectedRegIds] = useState<Set<string>>(new Set());
  const [selectedPartnerIds, setSelectedPartnerIds] = useState<Set<string>>(new Set());

  // 新規イベントフォーム
  const [newEvent, setNewEvent] = useState({
    title: '',
    type: 'info_session',
    pillar: 1,
    event_date: '',
    location: '',
    capacity: '',
    streaming_url: '',
    streaming_platform: '',
  });

  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async () => {
    setLoading(true);
    try {
    // イベント一覧取得
    // 管理画面は過去日程も表示する必要があるため専用APIを使う（公開APIは終了回を除外）
    const eventsRes = await fetch('/api/admin/events');
    /**
     * 🔴 セッション切れの扱い（2026-09-18 Googleログイン化）。
     *   8時間で切れるので、開いたまま翌日触ると401が返る。
     *   そのとき**一覧が空になって「データが消えた」と誤読される**のが最悪なので、
     *   ログイン画面へ送り直す。Basic認証のままの環境では401は来ない。
     */
    if (eventsRes.status === 401) {
      window.location.href = '/admin/login';
      return;
    }
    if (eventsRes.ok) {
      const eventsData = await eventsRes.json();
      setEvents(eventsData.events || []);
    }
    // 申込者一覧取得（admin API経由 — service role key使用）
    // 失敗の種類を記録する。空表示になったとき「消えた」と誤読させないため。
    const regsRes = await fetch('/api/admin/registrations');
    if (regsRes.ok) {
      const regsData = await regsRes.json();
      setRegistrations(regsData.registrations || []);
      // API が 200 でも error を返す経路がある（Supabase エラー時）
      setRegsFetchState(regsData.error ? 'error' : 'ok');
    } else {
      // 取得できなかったときは**前回の値を消さない**（消えたように見せない）
      setRegsFetchState(regsRes.status === 401 || regsRes.status === 403 ? 'auth' : 'error');
    }
    // パートナー一覧取得
    const partnersRes = await fetch('/api/admin/partners');
    if (partnersRes.ok) {
      const partnersData = await partnersRes.json();
      setPartners(partnersData.partners || []);
    }
    // 紹介者一覧取得
    const referralsRes = await fetch('/api/admin/referrals');
    if (referralsRes.ok) {
      const referralsData = await referralsRes.json();
      setReferrals(referralsData.referrals || []);
    }
    } catch {
      // fetch 自体が失敗（オフライン等）。**既に表示中の一覧は消さず**、
      // 「取得できなかった」ことだけを伝える。
      setRegsFetchState('error');
    }
    setLoading(false);
    // 一括削除後の再取得時は選択をクリア
    setSelectedRegIds(new Set());
    setSelectedPartnerIds(new Set());
  };

  /** 申込を削除（確認ダイアログあり・不可逆） */
  const handleDeleteRegistration = async (reg: Registration) => {
    const confirmMsg = `${reg.name} さんの申込を削除しますか？\nこの操作は取り消せません。`;
    if (!window.confirm(confirmMsg)) return;
    setDeleting(reg.id);
    try {
      const res = await fetch(`/api/admin/registrations?id=${encodeURIComponent(reg.id)}`, { method: 'DELETE' });
      const result = await res.json().catch(() => ({}));
      if (!res.ok || !result.ok) {
        alert(`削除に失敗しました: ${result.error || '不明なエラー'}`);
        return;
      }
      alert('申込を削除しました。');
      fetchData();
    } catch {
      alert('削除中にエラーが発生しました');
    } finally {
      setDeleting('');
    }
  };

  /** パートナーを削除（確認ダイアログあり・不可逆） */
  const handleDeletePartner = async (partner: Partner) => {
    const confirmMsg = `${partner.name} さんのパートナー登録を削除しますか？\nこの操作は取り消せません。`;
    if (!window.confirm(confirmMsg)) return;
    setDeleting(partner.id);
    try {
      const res = await fetch(`/api/admin/partners?id=${encodeURIComponent(partner.id)}`, { method: 'DELETE' });
      const result = await res.json().catch(() => ({}));
      if (!res.ok || !result.ok) {
        alert(`削除に失敗しました: ${result.error || '不明なエラー'}`);
        return;
      }
      alert('パートナーを削除しました。');
      fetchData();
    } catch {
      alert('削除中にエラーが発生しました');
    } finally {
      setDeleting('');
    }
  };

  /** 申込を一括削除（確認ダイアログあり・不可逆） */
  const handleBulkDeleteRegistrations = async () => {
    const ids = Array.from(selectedRegIds);
    if (ids.length === 0) {
      alert('削除する申込を選択してください。');
      return;
    }
    const confirmMsg = `選択した ${ids.length} 件の申込を削除しますか？\nこの操作は取り消せません。`;
    if (!window.confirm(confirmMsg)) return;
    setDeleting('bulk-regs');
    try {
      const res = await fetch(`/api/admin/registrations?id=${encodeURIComponent(ids.join(','))}`, { method: 'DELETE' });
      const result = await res.json().catch(() => ({}));
      if (!res.ok || !result.ok) {
        alert(`削除に失敗しました: ${result.error || '不明なエラー'}`);
        return;
      }
      alert(`${ids.length} 件の申込を削除しました。`);
      setSelectedRegIds(new Set());
      fetchData();
    } catch {
      alert('削除中にエラーが発生しました');
    } finally {
      setDeleting('');
    }
  };

  /** パートナーを一括削除（確認ダイアログあり・不可逆） */
  const handleBulkDeletePartners = async () => {
    const ids = Array.from(selectedPartnerIds);
    if (ids.length === 0) {
      alert('削除するパートナーを選択してください。');
      return;
    }
    const confirmMsg = `選択した ${ids.length} 件のパートナーを削除しますか？\nこの操作は取り消せません。`;
    if (!window.confirm(confirmMsg)) return;
    setDeleting('bulk-partners');
    try {
      const res = await fetch(`/api/admin/partners?id=${encodeURIComponent(ids.join(','))}`, { method: 'DELETE' });
      const result = await res.json().catch(() => ({}));
      if (!res.ok || !result.ok) {
        alert(`削除に失敗しました: ${result.error || '不明なエラー'}`);
        return;
      }
      alert(`${ids.length} 件のパートナーを削除しました。`);
      setSelectedPartnerIds(new Set());
      fetchData();
    } catch {
      alert('削除中にエラーが発生しました');
    } finally {
      setDeleting('');
    }
  };

  /** 行チェックのトグル */
  const toggleRegSelection = (id: string) => {
    setSelectedRegIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const togglePartnerSelection = (id: string) => {
    setSelectedPartnerIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const allPartnersSelected = partners.length > 0 && partners.every(p => selectedPartnerIds.has(p.id));
  const toggleAllPartners = () => {
    setSelectedPartnerIds(prev => {
      const next = new Set(prev);
      partners.forEach(p => next.add(p.id));
      if (allPartnersSelected) partners.forEach(p => next.delete(p.id));
      return next;
    });
  };

  /**
   * イベント作成。
   *
   * 🔴 2026-09-18 変更: 以前はブラウザから Supabase の REST API を直接呼んでおり、
   *   そのために接続URLと anon キーを画面のJSに埋め込む必要があった
   *   （NEXT_PUBLIC_ の値は配信ファイルに残るので第三者も読める）。
   *   いまは Basic 認証で守られた `/api/admin/events` 経由で作成するため、
   *   ブラウザに鍵を置かない。
   */
  const handleCreateEvent = async () => {
    try {
      const res = await fetch('/api/admin/events', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: newEvent.title,
          type: newEvent.type,
          pillar: Number(newEvent.pillar),
          event_date: new Date(newEvent.event_date).toISOString(),
          location: newEvent.location || null,
          capacity: newEvent.capacity ? Number(newEvent.capacity) : null,
          streaming_url: newEvent.streaming_url || null,
          streaming_platform: newEvent.streaming_platform || null,
          status: 'upcoming',
        }),
      });
      if (res.ok) {
        fetchData();
        setShowEventForm(false);
      } else {
        alert('イベント作成に失敗しました');
      }
    } catch {
      alert('イベント作成中にエラーが発生しました');
    }
  };

  const exportCSV = () => {
    if (registrations.length === 0) {
      alert('エクスポートするデータがありません');
      return;
    }
    const headers = [
      '名前', 'メール', '会社', '参加経路（本人申告）',
      '流入元(utm_source)', '流入種別(utm_medium)', '投稿単位(utm_campaign)',
      '紹介コード(referral_code)',
      '挑戦内容', 'ステータス', '完了メール送信', '申込日時',
    ];
    const rows = registrations.map(r => [
      r.name, r.email, r.company || '', r.referrer_source || '',
      r.utm_source || '', r.utm_medium || '', r.utm_campaign || '',
      // 列が無い環境では空欄ではなく「未計測」と書く（空欄＝紹介なしと読めてしまうため）
      'referral_code' in r ? (r.referral_code || '') : '（未計測）',
      r.challenge_description || '', r.status,
      r.confirmation_email_status === 'sent' ? '送信済み'
        : r.confirmation_email_status === 'failed' ? '未着（送信失敗）' : '記録なし',
      new Date(r.created_at).toLocaleString('ja-JP'),
    ]);
    const csv = [headers, ...rows].map(row =>
      row.map(cell => `"${String(cell).replace(/"/g, '""')}"`).join(',')
    ).join('\n');
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `registrations_${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
  };

  const filteredRegs = selectedEventId
    ? registrations.filter(r => r.event_id === selectedEventId)
    : registrations;

  /**
   * イベントごとの申込件数。
   * プルダウンに件数を出して、**0件のイベントを選ぶ前に分かる**ようにする。
   */
  const regCountByEventId = registrations.reduce<Record<string, number>>((acc, r) => {
    acc[r.event_id] = (acc[r.event_id] || 0) + 1;
    return acc;
  }, {});

  /**
   * 申込者一覧が0件のときに出す文言。
   * 「消えた」と誤読される空表示を、**0件の理由ごとに**言い分ける。
   * 件数はすべて state 由来（ハードコードしない）。
   */
  const registrationsEmptyMessage = (): string => {
    if (regsFetchState === 'auth') {
      return '一覧を取得できませんでした（ログインが切れています）。ページを再読み込みして、管理画面のユーザー名とパスワードを入力し直してください。';
    }
    if (regsFetchState === 'error') {
      return '一覧を取得できませんでした（通信またはサーバー側のエラー）。ページを再読み込みしてください。繰り返す場合は開発担当に連絡してください。';
    }
    if (selectedEventId) {
      const ev = events.find(e => e.id === selectedEventId);
      const evName = ev ? ev.title : 'このイベント';
      // 総件数は registrations.length から動的に埋める（来週19件目が入っても正しい）
      // プルダウンの選択肢名と**完全に同じ文字列**で案内する（画面の言葉と一致させる）
      return `「${evName}」の申込はまだ0件です。他のイベントの申込は残っています（プルダウンを「全イベント（${registrations.length}件）」に切り替えると${registrations.length}件表示されます）。`;
    }
    return '申込データがありません。LPが公開されると申込が蓄積されます。';
  };

  /** 全選択チェックボックス（一覧表示中の行すべて） */
  const allRegsSelected = filteredRegs.length > 0 && filteredRegs.every(r => selectedRegIds.has(r.id));
  const toggleAllRegs = () => {
    setSelectedRegIds(prev => {
      const next = new Set(prev);
      filteredRegs.forEach(r => next.add(r.id));
      if (allRegsSelected) filteredRegs.forEach(r => next.delete(r.id));
      return next;
    });
  };

  return (
    <div style={{ fontFamily: "'Noto Sans JP', sans-serif", maxWidth: 1100, margin: '0 auto', padding: 20 }}>
      {/* Header */}
      <div style={{ marginBottom: 24 }}>
        <h1 style={{ fontSize: 24, margin: '0 0 4px' }}>
          <a
            href="/"
            title="トップページへ"
            style={{ color: '#E60012', textDecoration: 'none', borderBottom: '2px solid transparent', cursor: 'pointer', transition: 'border-color .2s, opacity .2s' }}
            onMouseEnter={e => { e.currentTarget.style.borderBottomColor = '#E60012'; e.currentTarget.style.opacity = '0.8'; }}
            onMouseLeave={e => { e.currentTarget.style.borderBottomColor = 'transparent'; e.currentTarget.style.opacity = '1'; }}
          >
            KAMOファンディング 管理画面
          </a>
        </h1>
        <p style={{ color: '#999', fontSize: 13 }}>説明会・セミナー管理 + 申込者一覧</p>
      </div>

      {/* Quick Links */}
      <div style={{ marginBottom: 20, display: 'flex', gap: 12, flexWrap: 'wrap' }}>
        <a href="/ai-tool" style={{
          padding: '8px 16px', background: '#E60012', color: '#fff', borderRadius: 6, fontSize: 13,
        }}>
          🔥 AIクラファンページ作成ツール
        </a>
        <a href="/partners" style={{
          padding: '8px 16px', background: '#D4A017', color: '#fff', borderRadius: 6, fontSize: 13,
        }}>
          🤝 パートナー登録
        </a>
        <a href="/supporters" style={{
          padding: '8px 16px', background: '#333', color: '#fff', borderRadius: 6, fontSize: 13,
        }}>
          🎯 サポーター登録
        </a>
        {/* 🔴 共用PCで開いたままにしないための出口（2026-09-18）。
            Googleログイン以外の環境では何も起きないが、置いておいて害はない。 */}
        <a href="/api/admin-auth/logout" style={{
          padding: '8px 16px', background: '#fff', color: '#666',
          border: '1px solid #DDD', borderRadius: 6, fontSize: 13, marginLeft: 'auto',
        }}>
          ログアウト
        </a>
      </div>

      {/* Tabs
          🔴 スマホでタブが横にはみ出してページ全体が横スクロールするのを防ぐため折り返す。
             タブを増やすときはここに1つ足すだけで済む（matcher の保護は /admin/:path* のまま）。 */}
      <div style={{ display: 'flex', gap: 4, marginBottom: 20, borderBottom: '2px solid #E60012', flexWrap: 'wrap' }}>
        <TabButton active={tab === 'events'} onClick={() => setTab('events')}>
          イベント管理
        </TabButton>
        <TabButton active={tab === 'registrations'} onClick={() => setTab('registrations')}>
          申込者一覧
        </TabButton>
        <TabButton active={tab === 'partners'} onClick={() => setTab('partners')}>
          パートナー管理
        </TabButton>
        <TabButton active={tab === 'referrals'} onClick={() => setTab('referrals')}>
          紹介者一覧
        </TabButton>
        <TabButton active={tab === 'referral-links'} onClick={() => setTab('referral-links')}>
          紹介リンク
        </TabButton>
        <TabButton active={tab === 'ai'} onClick={() => setTab('ai')}>
          AI生成結果
        </TabButton>
        <TabButton active={tab === 'listing'} onClick={() => setTab('listing')}>
          掲載申し込み
        </TabButton>
        <TabButton active={tab === 'survey'} onClick={() => setTab('survey')}>
          アンケート
        </TabButton>
        {/* 2026-12-01 t iku依頼: /consult の申し込みを管理画面でも見られるようにする */}
        <TabButton active={tab === 'consult'} onClick={() => setTab('consult')}>
          相談（/consult）
        </TabButton>
        {/* 2026-12-06 t iku依頼: 個別相談の申込→予約→実施を1画面で見る */}
        <TabButton active={tab === 'dashboard'} onClick={() => setTab('dashboard')}>
          ダッシュボード
        </TabButton>
        {/* 2026-11-23 t iku指示: アクセス解析（GA4）への入口を管理画面のタブに置く */}
        <a
          href="https://analytics.google.com/analytics/web/#/a258672817p565418778/realtime/pages?params=_u..nav%3Dmaui"
          target="_blank"
          rel="noopener noreferrer"
          style={{
            padding: '10px 20px',
            borderBottom: '3px solid transparent',
            color: '#1A73E8',
            fontWeight: 'bold',
            fontSize: 14,
            textDecoration: 'none',
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            marginLeft: 'auto',
          }}
          title="Googleアナリティクス（リアルタイム）を新しいタブで開きます"
        >
          アナリティクス
          <span aria-hidden="true" style={{ fontSize: 12 }}>↗</span>
        </a>
      </div>

      {loading ? (
        <div style={{ textAlign: 'center', padding: 40, color: '#999' }}>読み込み中...</div>
      ) : (
        <>
          {/* Events Tab */}
          {tab === 'events' && (
            <div>
              <div style={{ marginBottom: 16, display: 'flex', justifyContent: 'space-between' }}>
                <h2 style={{ fontSize: 18 }}>イベント一覧</h2>
                <button onClick={() => setShowEventForm(!showEventForm)}
                  style={{
                    padding: '8px 16px',
                    borderRadius: 6,
                    border: 'none',
                    background: '#E60012',
                    color: '#fff',
                    cursor: 'pointer',
                    fontSize: 13,
                  }}>
                  + 新規イベント作成
                </button>
              </div>

              {showEventForm && (
                <div style={{
                  background: '#f9f9f9',
                  borderRadius: 8,
                  padding: 20,
                  marginBottom: 20,
                  border: '1px solid #e0e0e0',
                }}>
                  <h3 style={{ marginBottom: 16, fontSize: 15 }}>新規イベント</h3>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                    <Input label="タイトル" value={newEvent.title}
                      onChange={v => setNewEvent({ ...newEvent, title: v })} />
                    <Select label="タイプ" value={newEvent.type}
                      onChange={v => setNewEvent({ ...newEvent, type: v })}
                      options={[
                        { value: 'info_session', label: '説明会' },
                        { value: 'seminar', label: 'セミナー' },
                        { value: 'networking', label: '懇親会' },
                      ]} />
                    <Select label="Pillar" value={String(newEvent.pillar)}
                      onChange={v => setNewEvent({ ...newEvent, pillar: Number(v) })}
                      options={[
                        { value: '1', label: 'Pillar 1: 説明会' },
                        { value: '2', label: 'Pillar 2: セミナー' },
                        { value: '3', label: 'Pillar 3: 懇親会' },
                        { value: '4', label: 'Pillar 4: パートナー' },
                      ]} />
                    <Input label="開催日時" type="datetime-local" value={newEvent.event_date}
                      onChange={v => setNewEvent({ ...newEvent, event_date: v })} />
                    <Input label="会場/URL" value={newEvent.location}
                      onChange={v => setNewEvent({ ...newEvent, location: v })} />
                    <Input label="定員" type="number" value={newEvent.capacity}
                      onChange={v => setNewEvent({ ...newEvent, capacity: v })} />
                    <Input label="配信URL (Zoom/YouTube)" value={newEvent.streaming_url}
                      onChange={v => setNewEvent({ ...newEvent, streaming_url: v })} />
                    <Select label="配信プラットフォーム" value={newEvent.streaming_platform}
                      onChange={v => setNewEvent({ ...newEvent, streaming_platform: v })}
                      options={[
                        { value: '', label: 'なし' },
                        { value: 'zoom', label: 'Zoom' },
                        { value: 'youtube', label: 'YouTube Live' },
                      ]} />
                  </div>
                  <div style={{ marginTop: 16, display: 'flex', gap: 8 }}>
                    <button onClick={handleCreateEvent}
                      style={{ ...primaryBtn, fontSize: 13 }}>作成</button>
                    <button onClick={() => setShowEventForm(false)}
                      style={secondaryBtn}>キャンセル</button>
                  </div>
                </div>
              )}

              {events.length === 0 ? (
                <EmptyState message="イベントがありません。「新規イベント作成」から追加してください。" />
              ) : (
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}>
                  <thead>
                    <tr style={{ background: '#f5f5f5', textAlign: 'left' }}>
                      <Th>タイトル</Th>
                      <Th>タイプ</Th>
                      <Th>Pillar</Th>
                      <Th>開催日時</Th>
                      <Th>会場</Th>
                      <Th>定員</Th>
                      <Th>ステータス</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {events.map(ev => (
                      <tr key={ev.id} style={{ borderBottom: '1px solid #eee' }}>
                        <Td>{ev.title}</Td>
                        <Td>{typeLabels[ev.type] || ev.type}</Td>
                        <Td>{pillarLabels[ev.pillar] || `Pillar ${ev.pillar}`}</Td>
                        <Td>
                          {new Date(ev.event_date).toLocaleString('ja-JP')}
                          {ev.finished && (
                            <span style={{ marginLeft: 6, fontSize: 11, fontWeight: 700, color: '#666', background: '#eee', padding: '2px 6px', borderRadius: 4 }}>
                              終了
                            </span>
                          )}
                        </Td>
                        <Td>{ev.location || '-'}</Td>
                        <Td>{ev.capacity || '-'}</Td>
                        <Td>{ev.status}</Td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}

          {/* Registrations Tab */}
          {tab === 'registrations' && (
            <div>
              <div style={{
                marginBottom: 16, display: 'flex', justifyContent: 'space-between',
                alignItems: 'center', gap: 8, flexWrap: 'wrap',
              }}>
                <h2 style={{ fontSize: 18 }}>申込者一覧</h2>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', maxWidth: '100%' }}>
                  <select value={selectedEventId}
                    onChange={e => setSelectedEventId(e.target.value)}
                    style={{
                      padding: '6px 12px', borderRadius: 6, border: '1px solid #ddd', fontSize: 13,
                      // 長いイベント名でも横幅を押し広げない
                      maxWidth: 260, minWidth: 0,
                    }}>
                    <option value="">全イベント（{registrations.length}件）</option>
                    {events.map(ev => (
                      <option key={ev.id} value={ev.id}>
                        {ev.title}（{regCountByEventId[ev.id] || 0}件）
                      </option>
                    ))}
                  </select>
                  <button
                    onClick={handleBulkDeleteRegistrations}
                    disabled={selectedRegIds.size === 0 || deleting === 'bulk-regs'}
                    style={{
                      padding: '6px 12px',
                      borderRadius: 6,
                      border: '1px solid #f5c6c6',
                      background: selectedRegIds.size > 0 ? '#fdecea' : '#f9f9f9',
                      color: selectedRegIds.size > 0 ? '#d32f2f' : '#bbb',
                      cursor: selectedRegIds.size > 0 ? 'pointer' : 'not-allowed',
                      fontSize: 13,
                      fontWeight: 700,
                      whiteSpace: 'nowrap',
                    }}>
                    {deleting === 'bulk-regs' ? '削除中...' : `選択したものを削除 (${selectedRegIds.size})`}
                  </button>
                  <button onClick={exportCSV}
                    style={{ ...secondaryBtn, fontSize: 13 }}>
                    CSV出力
                  </button>
                </div>
              </div>

              <UtmSummary regs={filteredRegs} />

              {filteredRegs.length === 0 ? (
                <EmptyState message={registrationsEmptyMessage()} />
              ) : (
                // 列が多いので横スクロールで受ける（狭い画面でページ全体が横に広がるのを防ぐ）
                <div style={{ overflowX: 'auto', maxWidth: '100%', WebkitOverflowScrolling: 'touch' }}>
                {/* 🔴 minWidth を広げる（2026-09-24）。980pxだと全列が収まらず、
                    ブラウザが各列を無理に縮めて日本語が1文字ずつ縦に折れていた。
                    収まらないぶんは親の overflowX:auto（横スクロール）で受ける。 */}
                <table style={{ width: '100%', minWidth: 1500, borderCollapse: 'collapse', fontSize: 13, tableLayout: 'auto' }}>
                  <thead>
                    <tr style={{ background: '#f5f5f5', textAlign: 'left' }}>
                      <th style={{ padding: '10px 12px', fontSize: 12, color: '#666', width: 36 }}>
                        <input
                          type="checkbox"
                          checked={allRegsSelected}
                          onChange={toggleAllRegs}
                          title="全選択"
                        />
                      </th>
                      {/* 🔴 短い見出しが1文字ずつ縦に折れるのを防ぐ（2026-09-24） */}
                      <th style={{ padding: '10px 12px', fontSize: 12, color: '#666', whiteSpace: 'nowrap' }}>名前</th>
                      <th style={{ padding: '10px 12px', fontSize: 12, color: '#666', whiteSpace: 'nowrap' }}>メールアドレス</th>
                      {/* 🔴 幅を固定する（2026-09-24）。失敗理由の長文でこの列が広がり、
                          右側の「申込イベント」「挑戦内容」が縦1文字ずつに潰れていた。 */}
                      <th style={{ padding: '10px 12px', fontSize: 12, color: '#666', width: 300, minWidth: 300 }}>
                        完了メール送信
                      </th>
                      <th style={{ padding: '10px 12px', fontSize: 12, color: '#666', whiteSpace: 'nowrap' }}>申込イベント</th>
                      <Th>会社</Th>
                      <Th>参加経路</Th>
                      <th style={{ padding: '10px 12px', fontSize: 12, color: '#666', whiteSpace: 'nowrap' }}>流入元</th>
                      <Th>挑戦内容</Th>
                      <th style={{ padding: '10px 12px', fontSize: 12, color: '#666', whiteSpace: 'nowrap' }}>ステータス</th>
                      <th style={{ padding: '10px 12px', fontSize: 12, color: '#666', whiteSpace: 'nowrap' }}>申込日時</th>
                      <Th>操作</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredRegs.map(reg => (
                      <tr key={reg.id} style={{
                        borderBottom: '1px solid #eee',
                        // 未着（送信失敗）の行は選択色より優先して警告色にする
                        background: reg.confirmation_email_status === 'failed'
                          ? '#FFF3CD'
                          : selectedRegIds.has(reg.id) ? '#FFF5F5' : 'transparent',
                      }}>
                        <Td>
                          <input
                            type="checkbox"
                            checked={selectedRegIds.has(reg.id)}
                            onChange={() => toggleRegSelection(reg.id)}
                          />
                        </Td>
                        <Td style={{ whiteSpace: 'nowrap', verticalAlign: 'top' }}>{reg.name}</Td>
                        <Td style={{ whiteSpace: 'nowrap', verticalAlign: 'top' }}>{reg.email}</Td>
                        {/* 🔴 nowrap を外す（2026-09-24）。中の失敗理由を折り返させるため。
                            幅は列側（width:300）で固定しているので広がらない。 */}
                        <Td style={{ width: 300, minWidth: 300, verticalAlign: 'top' }}>
                          <EmailStatusCell reg={reg} onResent={fetchData} />
                        </Td>
                        {/* 🔴 最小幅を与える（2026-09-24）。隣が広がったとき、この列が
                            「第5回 KAMO ファ ン デ ィ」と1文字ずつ縦に潰れていた。 */}
                        <Td style={{ minWidth: 170, verticalAlign: 'top' }}>
                          {(() => {
                            const ev = events.find(e => e.id === reg.event_id);
                            if (!ev) return <span style={{ color: '#999' }}>-</span>;
                            return (
                              <span>
                                {ev.title}
                                <span style={{ display: 'block', fontSize: 11, color: '#666' }}>
                                  {pillarLabels[ev.pillar] || `Pillar ${ev.pillar}`}
                                </span>
                              </span>
                            );
                          })()}
                        </Td>
                        <Td style={{ minWidth: 110, verticalAlign: 'top' }}>{reg.company || '-'}</Td>
                        <Td style={{ minWidth: 90, verticalAlign: 'top' }}>{reg.referrer_source || '-'}</Td>
                        <Td style={{ fontSize: 12, whiteSpace: 'nowrap', verticalAlign: 'top' }}>
                          <UtmCell reg={reg} />
                        </Td>
                        {/* 紹介パートナーのリンク（/r/<code>）経由の申込。
                            列が未追加の環境では undefined なので、0ではなく「—」で出す */}
                        <Td style={{ fontSize: 12, whiteSpace: 'nowrap', verticalAlign: 'top' }}>
                          {'referral_code' in reg ? (
                            reg.referral_code
                              ? <span style={{ fontFamily: 'monospace', fontWeight: 700, color: '#27AE60' }}>{reg.referral_code}</span>
                              : <span style={{ color: '#999' }}>-</span>
                          ) : (
                            <span style={{ color: '#999' }} title="紹介コードの列が未追加のため不明">—</span>
                          )}
                        </Td>
                        <Td style={{ minWidth: 180, maxWidth: 220, color: '#E60012', cursor: 'help', verticalAlign: 'top' }}
                          title={reg.challenge_description || ''}>
                          {reg.challenge_description ? reg.challenge_description.slice(0, 40) + '...' : '-'}
                        </Td>
                        <Td style={{ whiteSpace: 'nowrap', verticalAlign: 'top' }}>{reg.status}</Td>
                        <Td style={{ whiteSpace: 'nowrap', verticalAlign: 'top' }}>{new Date(reg.created_at).toLocaleString('ja-JP')}</Td>
                        <Td>
                          <button
                            onClick={() => handleDeleteRegistration(reg)}
                            disabled={deleting === reg.id}
                            style={{
                              padding: '6px 12px',
                              borderRadius: 6,
                              border: '1px solid #f5c6c6',
                              background: '#fdecea',
                              color: '#d32f2f',
                              cursor: deleting === reg.id ? 'wait' : 'pointer',
                              fontSize: 12,
                              fontWeight: 700,
                              whiteSpace: 'nowrap',
                            }}>
                            {deleting === reg.id ? '削除中...' : '削除'}
                          </button>
                        </Td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                </div>
              )}
            </div>
          )}

          {/* Partners Tab */}
          {tab === 'partners' && (
            <div>
              <div style={{ marginBottom: 16, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <h2 style={{ fontSize: 18 }}>パートナー管理</h2>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button
                    onClick={handleBulkDeletePartners}
                    disabled={selectedPartnerIds.size === 0 || deleting === 'bulk-partners'}
                    style={{
                      padding: '6px 12px',
                      borderRadius: 6,
                      border: '1px solid #f5c6c6',
                      background: selectedPartnerIds.size > 0 ? '#fdecea' : '#f9f9f9',
                      color: selectedPartnerIds.size > 0 ? '#d32f2f' : '#bbb',
                      cursor: selectedPartnerIds.size > 0 ? 'pointer' : 'not-allowed',
                      fontSize: 13,
                      fontWeight: 700,
                      whiteSpace: 'nowrap',
                    }}>
                    {deleting === 'bulk-partners' ? '削除中...' : `選択したものを削除 (${selectedPartnerIds.size})`}
                  </button>
                  <a href="/partners" target="_blank" style={{ ...primaryBtn, fontSize: 13, textDecoration: 'none' }}>
                    パートナー登録ページ →
                  </a>
                  <a href="/supporters" target="_blank" style={{ ...secondaryBtn, fontSize: 13, textDecoration: 'none' }}>
                    サポーター登録ページ →
                  </a>
                </div>
              </div>

              <div style={{ background: '#f9f9f9', borderRadius: 8, padding: 20, marginBottom: 20, fontSize: 14, color: '#666' }}>
                <h3 style={{ fontSize: 15, marginBottom: 12, color: '#333' }}>3つのパートナータイプ</h3>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                  <thead>
                    <tr style={{ background: '#f0f0f0' }}>
                      <Th>タイプ</Th><Th>役割</Th><Th>報酬</Th><Th>参入ハードル</Th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr><Td>紹介パートナー</Td><Td>クラファン掲載候補を紹介</Td><Td>¥30,000〜50,000/件</Td><Td>登録のみ（無料）</Td></tr>
                    <tr><Td>認定アドバイザー</Td><Td>企画から支援までフルサポート</Td><Td>成功報酬10〜15%＋顧問料</Td><Td>養成講座修了</Td></tr>
                    <tr><Td>サポーター</Td><Td>PR・集客・熱量創出支援</Td><Td>成果報酬</Td><Td>説明会参加</Td></tr>
                  </tbody>
                </table>
              </div>

              {/* 流入元の集計（申込一覧と同じ UtmSummary を再利用） */}
              <UtmSummary
                regs={partners}
                unitLabel="登録"
                noteSuffix="列が未追加の間（マイグレーション未実行）は全件「不明」になります。"
              />

              {partners.length === 0 ? (
                <div style={{
                  textAlign: 'center', padding: 40, color: '#999',
                  background: '#f9f9f9', borderRadius: 8, fontSize: 14,
                }}>
                  パートナー登録データがまだありません。<br />
                  紹介コード（KAMO-XXXXXX）は登録時に自動発行され、紹介実績をトラッキングできます。
                </div>
              ) : (
                // 列が多いので横スクロールで受ける（狭い画面でページ全体が横に広がるのを防ぐ）
                <div style={{ overflowX: 'auto', maxWidth: '100%', WebkitOverflowScrolling: 'touch' }}>
                <table style={{ width: '100%', minWidth: 1080, borderCollapse: 'collapse', fontSize: 13 }}>
                  <thead>
                    <tr style={{ background: '#f5f5f5', textAlign: 'left' }}>
                      <th style={{ padding: '10px 12px', fontSize: 12, color: '#666', width: 36 }}>
                        <input
                          type="checkbox"
                          checked={allPartnersSelected}
                          onChange={toggleAllPartners}
                          title="全選択"
                        />
                      </th>
                      <Th>名前</Th>
                      <Th>メール</Th>
                      <Th>タイプ</Th>
                      <Th>組織</Th>
                      <Th>紹介コード</Th>
                      <Th>ステータス</Th>
                      <Th>流入元</Th>
                      <Th>規約同意</Th>
                      <Th>登録日時</Th>
                      <Th>操作</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {partners.map(partner => (
                      <tr key={partner.id} style={{ borderBottom: '1px solid #eee', background: selectedPartnerIds.has(partner.id) ? '#FFF5F5' : 'transparent' }}>
                        <Td>
                          <input
                            type="checkbox"
                            checked={selectedPartnerIds.has(partner.id)}
                            onChange={() => togglePartnerSelection(partner.id)}
                          />
                        </Td>
                        <Td>{partner.name}</Td>
                        <Td>{partner.email}</Td>
                        <Td>{partnerTypeLabels[partner.partner_type || ''] || partner.partner_type || '-'}</Td>
                        <Td>{partner.organization || '-'}</Td>
                        <Td style={{ fontWeight: 700, color: '#27AE60', fontFamily: 'monospace' }}>
                          {partner.referral_code || '-'}
                        </Td>
                        <Td>{partner.status || '-'}</Td>
                        <Td><UtmCell reg={partner} /></Td>
                        <Td>
                          {partner.terms_agreed ? (
                            <span style={{ color: '#27AE60', fontWeight: 700 }}>
                              ✅ 同意済
                              {partner.terms_agreed_at && (
                                <span style={{ display: 'block', fontSize: 11, color: '#666', fontWeight: 400 }}>
                                  {new Date(partner.terms_agreed_at).toLocaleString('ja-JP')}
                                </span>
                              )}
                            </span>
                          ) : (
                            <span style={{ color: '#999' }}>未同意</span>
                          )}
                        </Td>
                        <Td>{new Date(partner.created_at).toLocaleString('ja-JP')}</Td>
                        <Td>
                          <button
                            onClick={() => handleDeletePartner(partner)}
                            disabled={deleting === partner.id}
                            style={{
                              padding: '6px 12px',
                              borderRadius: 6,
                              border: '1px solid #f5c6c6',
                              background: '#fdecea',
                              color: '#d32f2f',
                              cursor: deleting === partner.id ? 'wait' : 'pointer',
                              fontSize: 12,
                              fontWeight: 700,
                              whiteSpace: 'nowrap',
                            }}>
                            {deleting === partner.id ? '削除中...' : '削除'}
                          </button>
                        </Td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                </div>
              )}
            </div>
          )}

          {/* Referrals Tab — 紹介者一覧 */}
          {tab === 'referrals' && (
            <div>
              <h2 style={{ fontSize: 18, fontWeight: 700, marginBottom: 4 }}>紹介者一覧</h2>
              <p style={{ fontSize: 13, color: '#666', marginBottom: 16 }}>
                紹介パートナーが登録した紹介者の一覧です（{referrals.length}件）。
              </p>
              {referrals.length === 0 ? (
                <div style={{ textAlign: 'center', padding: 40, color: '#999' }}>まだ紹介者の登録はありません</div>
              ) : (
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                  <thead>
                    <tr style={{ background: '#f5f5f5', textAlign: 'left' }}>
                      <Th>紹介者氏名</Th>
                      <Th>ご関係</Th>
                      <Th>会社・団体</Th>
                      <Th>紹介パートナー</Th>
                      <Th>紹介コード</Th>
                      <Th>規約同意</Th>
                      <Th>登録日時</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {referrals.map(r => (
                      <tr key={r.id} style={{ borderBottom: '1px solid #eee' }}>
                        <Td>{r.referred_contact_name || '-'}</Td>
                        <Td>{r.relationship || extractFromNotes(r.notes, 'ご関係') || '-'}</Td>
                        <Td>{r.referred_company_name || '-'}</Td>
                        <Td>{r.partners?.name || '-'}</Td>
                        <Td style={{ fontWeight: 700, color: '#27AE60', fontFamily: 'monospace' }}>
                          {r.partners?.referral_code || '-'}
                        </Td>
                        <Td>
                          {r.terms_agreed || extractFromNotes(r.notes, '紹介料規約に同意') ? (
                            <span style={{ color: '#27AE60', fontWeight: 700 }}>
                              ✅ 同意済
                              <span style={{ display: 'block', fontSize: 11, color: '#666', fontWeight: 400 }}>
                                {r.terms_agreed_at
                                  ? new Date(r.terms_agreed_at).toLocaleString('ja-JP')
                                  : extractFromNotes(r.notes, '紹介料規約に同意')}
                              </span>
                            </span>
                          ) : (
                            <span style={{ color: '#999' }}>未同意</span>
                          )}
                        </Td>
                        <Td>{new Date(r.created_at).toLocaleString('ja-JP')}</Td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}

          {/* 紹介リンクタブ（パートナー別の申込数） */}
          {tab === 'referral-links' && <ReferralLinksPanel />}
          {tab === 'consult' && <ConsultBookingsPanel />}
          {tab === 'dashboard' && <ConsultDashboardPanel />}

          {/* AI生成結果タブ */}
          {tab === 'ai' && <AIGenerationsPanel />}

          {/* 掲載申し込みタブ */}
          {tab === 'listing' && <ListingApplicationsPanel />}
          {tab === 'survey' && <SurveyPanel />}
        </>
      )}

      <div style={{ marginTop: 30, padding: 16, background: '#fff3cd', borderRadius: 8, fontSize: 13, color: '#856404' }}>
        ⚠️ 削除したデータは元に戻せません。削除前に対象者へ確認を行ってください。
        / AIツールは <a href="/ai-tool" style={{ color: '#E60012' }}>こちら</a> から利用可能です。
      </div>
    </div>
  );
}

/**
 * 紹介リンクタブのデータ（/api/admin/referral-stats）。
 * applications が null のときは「0件」ではなく**読めていない**（列が未追加）。
 * 画面では 0 と区別して「—」で出す。
 */
interface ReferralPartnerStat {
  id: string;
  name: string;
  email: string | null;
  organization: string | null;
  partnerType: string | null;
  status: string | null;
  code: string | null;
  shareUrl: string | null;
  applications: number | null;
  lastAppliedAt: string | null;
}

interface ReferralStats {
  ok: boolean;
  columnAvailable: boolean;
  columnError: string | null;
  partners: ReferralPartnerStat[];
  totals: {
    applications: number | null;
    unassigned: number | null;
    withApplications: number | null;
    partners: number;
  };
  unknownCodes: Array<{ code: string; count: number; lastAppliedAt: string | null }>;
}

const primaryBtn: React.CSSProperties = {
  padding: '10px 20px',
  borderRadius: 6,
  border: 'none',
  background: '#E60012',
  color: '#fff',
  cursor: 'pointer',
};

const secondaryBtn: React.CSSProperties = {
  padding: '10px 20px',
  borderRadius: 6,
  border: '1px solid #ddd',
  background: '#fff',
  color: '#333',
  cursor: 'pointer',
};

/** AI生成結果タブ（送信された生成内容の一覧＋詳細） */
function AIGenerationsPanel() {
  const [rows, setRows] = useState<AIGenerationRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState('');
  const [detail, setDetail] = useState<AIGenerationDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [copied, setCopied] = useState(false);
  // 削除処理中の行id（ボタンの二度押し防止）
  const [deletingId, setDeletingId] = useState<string | null>(null);
  // フォロー承認の処理中id（二度押し防止）と結果メッセージ
  const [followupBusy, setFollowupBusy] = useState<string | null>(null);
  const [followupMsg, setFollowupMsg] = useState('');
  const [pendingFollowups, setPendingFollowups] = useState<AiFollowupPending[]>([]);
  const [followupPreview, setFollowupPreview] = useState<{ subject: string; html: string } | null>(null);

  const loadRows = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/admin/ai-generations');
      const data = await res.json();
      setRows(data.generations ?? []);
      if (data.needsMigration) setNotice(data.error || '保存先テーブルが未作成です');
      else if (data.followupColumnMissing) setNotice('フォロー機能のSQL（migration-ai-sheet-followup-2026-12-02.sql）が未実行です');
      else setNotice('');
    } catch {
      setNotice('取得に失敗しました');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadRows();
  }, []);

  const openDetail = async (id: string) => {
    setDetailLoading(true);
    try {
      const res = await fetch(`/api/admin/ai-generations?id=${id}`);
      const data = await res.json();
      setDetail(data.generation ?? null);
    } finally {
      setDetailLoading(false);
    }
  };

  /**
   * AI生成結果を1件だけ削除する（確認ダイアログあり・不可逆）。
   * 一括削除は意図的に用意していない（誤削除の巻き込みを構造的に防ぐ）。
   */
  const handleDelete = async (row: { id: string; title: string; created_at: string }) => {
    const label = row.title || '（案件名なし）';
    const confirmMsg =
      `この生成結果を削除しますか？\n\n` +
      `案件名: ${label}\n` +
      `送信日時: ${formatJst(row.created_at)}\n\n` +
      `この操作は取り消せません。`;
    if (!window.confirm(confirmMsg)) return;

    setDeletingId(row.id);
    try {
      const res = await fetch(`/api/admin/ai-generations?id=${encodeURIComponent(row.id)}`, {
        method: 'DELETE',
      });
      const result = await res.json();
      if (!res.ok || !result.ok) {
        alert(`削除に失敗しました: ${result.error || '不明なエラー'}`);
        return;
      }
      alert('生成結果を削除しました。');
      // 詳細を開いたまま削除した場合は一覧に戻す
      setDetail(prev => (prev && prev.id === row.id ? null : prev));
      setRows(prev => prev.filter(r => r.id !== row.id));
    } catch {
      alert('削除中にエラーが発生しました');
    } finally {
      setDeletingId(null);
    }
  };

  /**
   * フォロー（リマインド）の承認・見送り。
   * 🔴 2026-12-02 t iku指示: 自動送信はせず、ここで内容と宛先を確認してから送る。
   */
  const handleFollowup = async (row: AiFollowupPending, action: 'approve' | 'skip') => {
    if (action === 'approve') {
      const ok = window.confirm(
        `この宛先にフォロー（リマインド）メールを送信しますか？\n\n` +
        `宛先: ${row.contact_email || '（メールなし）'}\n` +
        `案件名: ${row.title || '（案件名なし）'}\n\n` +
        `送信後は取り消せません。`
      );
      if (!ok) return;
    }
    setFollowupBusy(row.id);
    setFollowupMsg('');
    try {
      const res = await fetch('/api/admin/ai-followups', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: row.id, action }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        alert(data.error || '処理に失敗しました');
        if (data.needsMigration) setNotice('フォロー機能のSQLが未実行です');
        return;
      }
      setFollowupMsg(action === 'approve' ? '送信しました' : '見送りにしました');
      await loadRows();
    } catch {
      alert('通信エラーが発生しました');
    } finally {
      setFollowupBusy(null);
    }
  };

  /** 承認前に送信文面を確認する */
  const openFollowupPreview = async (id: string) => {
    try {
      const res = await fetch(`/api/admin/ai-followups?id=${encodeURIComponent(id)}`);
      const data = await res.json();
      if (!res.ok || !data.ok) {
        alert(data.error || '文面の取得に失敗しました');
        return;
      }
      setFollowupPreview({ subject: data.subject, html: data.html });
    } catch {
      alert('通信エラーが発生しました');
    }
  };

  const copyDetailJSON = async () => {
    if (!detail) return;
    await navigator.clipboard.writeText(JSON.stringify(detail.page, null, 2));
    setCopied(true);
    setTimeout(() => setCopied(false), 3000);
  };

  if (loading) return <div style={{ textAlign: 'center', padding: 40, color: '#999' }}>読み込み中...</div>;

  return (
    <div>
      {notice && (
        <div style={{
          background: '#FFF8E1', border: '1px solid #E6D9A8', borderRadius: 8,
          padding: 16, marginBottom: 16, fontSize: 13,
        }}>
          ⚠️ {notice}
        </div>
      )}

      {!detail && pendingFollowups.length > 0 && (
        <div style={{
          background: '#FFF8E1', border: '1px solid #E6D9A8', borderRadius: 8,
          padding: 16, marginBottom: 16,
        }}>
          <div style={{ fontWeight: 'bold', fontSize: 15, marginBottom: 4 }}>
            フォロー送信の承認待ち {pendingFollowups.length}件
          </div>
          <p style={{ fontSize: 12, color: '#8A6D1F', margin: '0 0 12px' }}>
            自動では送信されません。宛先を確認し、承認すると1通ずつ送信します（見送る場合は送りません）。
          </p>
          {followupMsg && (
            <p style={{ color: '#27AE60', fontWeight: 'bold', fontSize: 13, margin: '0 0 8px' }}>{followupMsg}</p>
          )}
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13, background: '#fff' }}>
              <thead style={{ background: '#FFFDF0', textAlign: 'left' }}>
                <tr>
                  <Th>提出日時</Th>
                  <Th>起案者</Th>
                  <Th>案件名</Th>
                  <Th>宛先</Th>
                  <Th>操作</Th>
                </tr>
              </thead>
              <tbody>
                {pendingFollowups.map(r => (
                  <tr key={r.id} style={{ borderTop: '1px solid #eee' }}>
                    <Td>{formatJst(r.created_at)}</Td>
                    <Td>{r.creator_name || '—'}</Td>
                    <Td>{r.title || '—'}</Td>
                    <Td>{r.contact_email || '—'}</Td>
                    <Td>
                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                        <button
                          onClick={() => openFollowupPreview(r.id)}
                          style={{
                            padding: '6px 12px', borderRadius: 6, border: '1px solid #E6D9A8',
                            background: '#fff', color: '#8A6D1F', fontSize: 12, cursor: 'pointer',
                          }}
                        >
                          文面を見る
                        </button>
                        <button
                          onClick={() => handleFollowup(r, 'approve')}
                          disabled={followupBusy === r.id}
                          style={{
                            padding: '6px 12px', borderRadius: 6, border: 'none',
                            background: '#E60012', color: '#fff', fontSize: 12,
                            cursor: followupBusy === r.id ? 'default' : 'pointer',
                            opacity: followupBusy === r.id ? 0.6 : 1,
                          }}
                        >
                          承認して送信
                        </button>
                        <button
                          onClick={() => handleFollowup(r, 'skip')}
                          disabled={followupBusy === r.id}
                          style={{
                            padding: '6px 12px', borderRadius: 6, border: '1px solid #ddd',
                            background: '#fff', color: '#666', fontSize: 12,
                            cursor: followupBusy === r.id ? 'default' : 'pointer',
                            opacity: followupBusy === r.id ? 0.6 : 1,
                          }}
                        >
                          見送る
                        </button>
                      </div>
                    </Td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {detail ? (
        <div>
          <button onClick={() => setDetail(null)} style={{
            padding: '8px 16px', borderRadius: 6, border: '1px solid #ddd',
            background: '#fff', cursor: 'pointer', fontSize: 13, marginBottom: 16,
          }}>
            ← 一覧に戻る
          </button>
          {detailLoading ? (
            <div style={{ color: '#999' }}>読み込み中...</div>
          ) : (
            <div>
              <h2 style={{ fontSize: 20, margin: '0 0 4px' }}>{detail.title}</h2>
              <p style={{ color: '#666', fontSize: 14, margin: '0 0 4px' }}>{detail.subtitle}</p>
              <div style={{ marginBottom: 16 }}>
                <p style={{ color: '#999', fontSize: 13, margin: '0 0 4px' }}>
                  送信日時: {formatJst(detail.created_at)} ／ 起案者: {detail.creator_name || '—'}
                  {detail.organization ? `（${detail.organization}）` : ''}
                  {detail.goal_amount ? ` ／ 目標金額: ¥${Number(detail.goal_amount).toLocaleString()}` : ''}
                  {` ／ フォロー: ${
                    detail.followup_status === 'pending'
                      ? '承認待ち'
                      : detail.followup_status === 'skipped'
                        ? '見送り'
                        : detail.followup_sent_at
                          ? `送信済み ${formatJst(detail.followup_sent_at)}`
                          : '未処理'
                  }`}
                </p>
                {detail.followup_error && (
                  <p style={{ color: '#C0392B', fontSize: 12, margin: 0 }}>
                    フォロー送信の直近の失敗: {detail.followup_error}
                  </p>
                )}
              </div>
              {detail.bank_account && (
                <div style={{
                  background: '#FFF8E1', border: '1px solid #E6D9A8', borderRadius: 8,
                  padding: 16, marginBottom: 16, fontSize: 13,
                }}>
                  <div style={{ fontWeight: 'bold', marginBottom: 8 }}>支援金振込口座</div>
                  <div style={{ display: 'grid', gap: 4, fontFamily: 'monospace' }}>
                    <div>銀行名: {detail.bank_account.bankName || '—'}</div>
                    <div>支店名: {detail.bank_account.branchName || '—'}</div>
                    <div>口座種別: {detail.bank_account.accountType || '—'}</div>
                    <div>口座番号: {detail.bank_account.accountNumber || '—'}</div>
                    <div>口座名義: {detail.bank_account.accountHolder || '—'}</div>
                  </div>
                  <p style={{ color: '#8A6D1F', margin: '8px 0 0', fontSize: 12 }}>
                    ※ この情報は掲載用JSON・PDFには含まれません（管理画面でのみ表示されます）。
                  </p>
                </div>
              )}

              {/* 🔴 事務局提出用の連絡先（2026-09-25 に起案者住所を追加）。
                  口座と同じく掲載物には出さない情報なので、同じ扱いで囲って表示する。 */}
              {(detail.contact_email || detail.contact_phone || detail.contact_address) && (
                <div style={{
                  background: '#F3F7FF', border: '1px solid #C8D8F0', borderRadius: 8,
                  padding: 16, marginBottom: 16, fontSize: 13,
                }}>
                  <div style={{ fontWeight: 'bold', marginBottom: 8 }}>事務局への連絡先</div>
                  <div style={{ display: 'grid', gap: 4 }}>
                    <div>メールアドレス: {detail.contact_email || '—'}</div>
                    <div>電話番号: {detail.contact_phone || '—'}</div>
                    <div style={{ whiteSpace: 'pre-wrap' }}>
                      起案者住所: {detail.contact_address || '—'}
                    </div>
                  </div>
                  <p style={{ color: '#3A5A8A', margin: '8px 0 0', fontSize: 12 }}>
                    ※ この情報は掲載用JSON・PDFには含まれません（管理画面でのみ表示されます）。
                  </p>
                </div>
              )}

              <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 16 }}>
                <button onClick={copyDetailJSON} style={{
                  padding: '10px 18px', borderRadius: 6, border: 'none',
                  background: '#E60012', color: '#fff', cursor: 'pointer', fontSize: 13,
                }}>
                  JSONをコピー
                </button>
                <a
                  href={`/admin/ai-print/${detail.id}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{
                    display: 'inline-block',
                    padding: '10px 18px', borderRadius: 6, border: '1px solid #E60012',
                    background: '#fff', color: '#E60012', fontSize: 13, textDecoration: 'none',
                  }}
                >
                  PDFでダウンロード
                </a>
                <button
                  onClick={() => handleDelete(detail)}
                  disabled={deletingId === detail.id}
                  style={{
                    padding: '10px 18px', borderRadius: 6, border: '1px solid #C0392B',
                    background: '#fff', color: '#C0392B', fontSize: 13,
                    cursor: deletingId === detail.id ? 'default' : 'pointer',
                    opacity: deletingId === detail.id ? 0.6 : 1,
                  }}
                >
                  {deletingId === detail.id ? '削除中...' : 'この生成結果を削除'}
                </button>
                {copied && <span style={{ alignSelf: 'center', color: '#27AE60', fontSize: 13, fontWeight: 'bold' }}>✅ コピーしました</span>}
              </div>
              {/* 掲載内容の全文。PDFと同じ体裁で表示する（JSONの生データは「JSONをコピー」から取得） */}
              <style jsx global>{generatedDocStyles}</style>
              {detail.page ? (
                <GeneratedPageDoc page={detail.page as GeneratedPageData} />
              ) : (
                <div style={{ color: '#999', fontSize: 13 }}>掲載内容が保存されていません。</div>
              )}
            </div>
          )}
        </div>
      ) : rows.length === 0 ? (
        <div style={{ textAlign: 'center', padding: 40, color: '#999', fontSize: 14 }}>
          送信された生成結果はまだありません。
        </div>
      ) : (
        <div style={{ background: '#fff', borderRadius: 8, overflowX: 'auto', border: '1px solid #eee' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
            <thead style={{ background: '#f7f7f7', textAlign: 'left' }}>
              <tr>
                <Th>送信日時（JST）</Th>
                <Th>案件名</Th>
                <Th>起案者 / 組織</Th>
                <Th>目標金額</Th>
                <Th>生成</Th>
                <Th>振込口座</Th>
                <Th>詳細</Th>
                <Th>PDF</Th>
                <Th>削除</Th>
              </tr>
            </thead>
            <tbody>
              {rows.map(r => (
                <tr key={r.id} style={{ borderTop: '1px solid #eee' }}>
                  <td style={{ padding: '10px 12px', whiteSpace: 'nowrap' }}>{formatJst(r.created_at)}</td>
                  <td style={{ padding: '10px 12px' }}>{r.title}</td>
                  <td style={{ padding: '10px 12px' }}>
                    {r.creator_name || '—'}
                    {r.organization ? <span style={{ color: '#999' }}>{` / ${r.organization}`}</span> : null}
                  </td>
                  <td style={{ padding: '10px 12px', whiteSpace: 'nowrap' }}>
                    {r.goal_amount ? `¥${Number(r.goal_amount).toLocaleString()}` : '—'}
                  </td>
                  <td style={{ padding: '10px 12px', color: '#999' }}>{r.generation_mode || '—'}</td>
                  <td style={{ padding: '10px 12px', whiteSpace: 'nowrap', fontFamily: 'monospace', fontSize: 12 }}>
                    {r.bank_masked || '—'}
                  </td>
                  <td style={{ padding: '10px 12px' }}>
                    <button onClick={() => openDetail(r.id)} style={{
                      padding: '6px 12px', borderRadius: 6, border: '1px solid #E60012',
                      background: '#fff', color: '#E60012', cursor: 'pointer', fontSize: 12,
                    }}>
                      表示
                    </button>
                  </td>
                  <td style={{ padding: '10px 12px' }}>
                    <a
                      href={`/admin/ai-print/${r.id}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{
                        display: 'inline-block',
                        padding: '6px 12px', borderRadius: 6, border: 'none',
                        background: '#E60012', color: '#fff', fontSize: 12,
                        textDecoration: 'none', whiteSpace: 'nowrap',
                      }}
                    >
                      PDF
                    </a>
                  </td>
                  <td style={{ padding: '10px 12px' }}>
                    <button
                      onClick={() => handleDelete(r)}
                      disabled={deletingId === r.id}
                      style={{
                        padding: '6px 12px', borderRadius: 6, border: '1px solid #C0392B',
                        background: '#fff', color: '#C0392B', fontSize: 12,
                        whiteSpace: 'nowrap',
                        cursor: deletingId === r.id ? 'default' : 'pointer',
                        opacity: deletingId === r.id ? 0.6 : 1,
                      }}
                    >
                      {deletingId === r.id ? '削除中...' : '削除'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {followupPreview && (
        <div
          onClick={() => setFollowupPreview(null)}
          style={{
            position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 1000,
            padding: 20, overflow: 'auto',
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              maxWidth: 720, margin: '40px auto', background: '#fff', borderRadius: 8,
              padding: 20, boxShadow: '0 10px 30px rgba(0,0,0,0.2)',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
              <div>
                <div style={{ fontSize: 12, color: '#999' }}>送信するメール</div>
                <div style={{ fontWeight: 'bold', fontSize: 15 }}>{followupPreview.subject}</div>
              </div>
              <button
                onClick={() => setFollowupPreview(null)}
                style={{ padding: '6px 12px', borderRadius: 6, border: '1px solid #ddd', background: '#fff', cursor: 'pointer' }}
              >
                閉じる
              </button>
            </div>
            <div
              style={{ marginTop: 12, border: '1px solid #eee', borderRadius: 6, maxHeight: '65vh', overflow: 'auto', background: '#fff' }}
              dangerouslySetInnerHTML={{ __html: followupPreview.html }}
            />
          </div>
        </div>
      )}
    </div>
  );
}

interface AIGenerationRow {
  id: string;
  title: string;
  subtitle: string | null;
  creator_name: string | null;
  organization: string | null;
  goal_amount: number | null;
  generation_mode: string | null;
  created_at: string;
  /** 一覧では口座は「銀行名 ****下4桁」のマスク文字列のみ受け取る */
  bank_masked?: string | null;
  /** 提出後フォローの状態（2026-12-02）。NULL=未処理 / pending / sent / skipped */
  followup_status?: string | null;
  followup_pending_at?: string | null;
}

/** フォロー承認待ちの1件（/api/admin/ai-followups） */
interface AiFollowupPending {
  id: string;
  title: string | null;
  creator_name: string | null;
  contact_email: string | null;
  created_at: string;
  followup_pending_at: string | null;
}

interface BankAccount {
  bankName?: string;
  branchName?: string;
  accountType?: string;
  accountNumber?: string;
  accountHolder?: string;
}

interface AIGenerationDetail extends AIGenerationRow {
  page: unknown;
  hearing_input: unknown;
  /** 詳細画面のみ全体を表示する */
  bank_account?: BankAccount | null;
  /** 事務局提出用の連絡先。掲載用JSON・PDFには含まれない */
  contact_email?: string | null;
  contact_phone?: string | null;
  /** 起案者住所（2026-09-25 追加）。過去データには無いので null 許容 */
  contact_address?: string | null;
  /** 提出後のフォロー（リマインド）メール送信日時（2026-12-02 追加）。未送信は null */
  followup_sent_at?: string | null;
  /** フォローメールの直近の失敗理由（成功時 null） */
  followup_error?: string | null;
}

/** UTC の ISO 文字列を日本時間の表記に変換する */
function formatJst(iso: string): string {
  if (!iso) return '—';
  return new Intl.DateTimeFormat('ja-JP', {
    timeZone: 'Asia/Tokyo',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit',
  }).format(new Date(iso)) + ' JST';
}

/**
 * 一覧の「完了メール送信」セル。
 * メールアドレス列とは別に、届いたかどうかだけを示す。
 * 送信失敗（未着）のときは、その場から手動で再送できる。
 */
function EmailStatusCell({ reg, onResent }: { reg: Registration; onResent: () => void }) {
  const [sending, setSending] = useState(false);
  const [msg, setMsg] = useState('');
  const status = reg.confirmation_email_status || 'unknown';
  // 失敗理由が「宛先の形式」なら、同じ宛先への再送は無意味（必ずまた失敗する）
  const err = reg.confirmation_email_error || '';
  const isBadAddress = /宛先メールアドレスの形式|Invalid `to` field|Invalid to field/i.test(err);
  const [fixedEmail, setFixedEmail] = useState(reg.email || '');

  /**
   * 再送。`overrideEmail` を渡すと宛先を訂正して送る。
   *
   * 🔴 「宛先の形式が不正」で失敗した申込は、登録アドレス自体が壊れているため
   *   そのまま再送しても必ずまた失敗する。訂正して送れる導線が要る（2026-09-24）。
   */
  const resend = async (overrideEmail?: string) => {
    const dest = overrideEmail || reg.email;
    // 二重送信を避けるため、押す前に必ず確認する
    if (!confirm(`${reg.name} さん（${dest}）へ申込完了メールを送信します。よろしいですか？`)) return;
    setSending(true);
    setMsg('');
    try {
      const res = await fetch('/api/admin/resend-confirmation', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          registration_id: reg.id,
          ...(overrideEmail ? { email: overrideEmail } : {}),
        }),
      });
      const d = await res.json().catch(() => ({}));
      if (res.ok && d.ok) {
        setMsg('再送しました');
        onResent();
      } else if (d.code === 'ALREADY_SENT') {
        setMsg('既に送信済みのため中止しました');
      } else {
        setMsg(d.error || '再送に失敗しました');
      }
    } catch {
      setMsg('再送に失敗しました');
    } finally {
      setSending(false);
    }
  };

  if (status === 'sent') {
    return (
      <span style={{ color: '#1E7B34', fontWeight: 700, fontSize: 12 }}
        title={reg.confirmation_email_at ? `送信: ${new Date(reg.confirmation_email_at).toLocaleString('ja-JP')}` : ''}>
        ✓ 送信済み
      </span>
    );
  }

  if (status === 'failed') {
    return (
      <span style={{ display: 'block', fontSize: 12, width: 276, maxWidth: 276 }}>
        <span style={{ color: '#B8000E', fontWeight: 900, display: 'block' }}
          title={reg.confirmation_email_error || ''}>
          ⚠ 未着（送信失敗）
        </span>
        {/* 🔴 失敗の理由を画面に出す（2026-09-24）。
            これまで title 属性（マウスを乗せたときだけ出るツールチップ）にしか
            入れていなかったため、運営は「なぜ失敗したか」を知る手段が無く、
            原因調査のたびにログを見るしかなかった。原因が分かれば
            「再送して直るのか（一時的な障害）」「宛先が誤っていて直らないのか」を
            その場で判断できる。 */}
        {reg.confirmation_email_error && (
          <span style={{
            display: 'block', marginTop: 4, padding: '6px 8px',
            background: '#FFF1F2', border: '1px solid #F3C2C6', borderRadius: 4,
            color: '#8A1F26', fontSize: 11, lineHeight: 1.5,
            // 🔴 枠からはみ出さないための3点セット。
            //   長い英語エラーは空白が少なく、overflowWrap が無いと1語として扱われて突き抜ける。
            whiteSpace: 'normal', overflowWrap: 'anywhere', wordBreak: 'break-word',
          }}>
            {reg.confirmation_email_error}
          </span>
        )}
        {reg.confirmation_email_at && (
          <span style={{ display: 'block', marginTop: 2, color: '#888', fontSize: 10 }}>
            {formatJst(reg.confirmation_email_at)}
          </span>
        )}
        {/* 🔴 宛先の形式が原因の失敗は、同じアドレスに再送しても必ずまた失敗する。
            その場合だけ「宛先を直して送る」入力欄を出す（2026-09-24）。 */}
        {isBadAddress ? (
          <span style={{ display: 'block', marginTop: 4 }}>
            {/* 入力欄とボタンは縦に積む。横並びだと列幅300pxに収まらず枠を突き抜ける。 */}
            <input
              type="email"
              value={fixedEmail}
              onChange={e => setFixedEmail(e.target.value)}
              placeholder="正しいメールアドレス"
              style={{
                display: 'block', width: '100%', boxSizing: 'border-box',
                padding: '5px 7px', fontSize: 12,
                border: '1px solid #B8000E', borderRadius: 4,
              }}
            />
            <button
              onClick={() => resend(fixedEmail.trim())}
              disabled={sending || !fixedEmail.trim()}
              style={{
                display: 'block', width: '100%', marginTop: 4,
                padding: '6px 10px', fontSize: 12, fontWeight: 700,
                borderRadius: 4, border: 'none',
                cursor: sending || !fixedEmail.trim() ? 'not-allowed' : 'pointer',
                background: sending || !fixedEmail.trim() ? '#ccc' : '#E60012', color: '#fff',
              }}
            >
              {sending ? '送信中...' : '訂正して送る'}
            </button>
            <span style={{ display: 'block', marginTop: 2, color: '#888', fontSize: 10 }}>
              申込者の入力ミスです。正しいアドレスに直すと登録内容も更新されます。
            </span>
          </span>
        ) : (
          <button
            onClick={() => resend()}
            disabled={sending}
            style={{
              marginTop: 4, padding: '4px 10px', fontSize: 11, fontWeight: 700,
              borderRadius: 4, border: 'none', cursor: sending ? 'not-allowed' : 'pointer',
              background: sending ? '#ccc' : '#E60012', color: '#fff',
            }}
          >
            {sending ? '送信中...' : '再送する'}
          </button>
        )}
        {msg && <span style={{ display: 'block', marginTop: 3, color: '#666', fontSize: 11 }}>{msg}</span>}
      </span>
    );
  }

  // 記録なし。この仕組みの導入前に申し込まれた分がここに入る。
  // 「失敗」と断定せず、必要なら手動で送れるようにしておく。
  return (
    <span style={{ display: 'inline-block', fontSize: 12 }}>
      <span style={{ color: '#999', display: 'block' }} title="この機能の導入前の申込です">記録なし</span>
      <button
        onClick={() => resend()}
        disabled={sending}
        style={{
          marginTop: 4, padding: '4px 10px', fontSize: 11,
          borderRadius: 4, border: '1px solid #ccc', cursor: sending ? 'not-allowed' : 'pointer',
          background: '#fff', color: '#666',
        }}
      >
        {sending ? '送信中...' : '送信する'}
      </button>
      {msg && <span style={{ display: 'block', marginTop: 3, color: '#666', fontSize: 11 }}>{msg}</span>}
    </span>
  );
}

/** 一覧の「流入元」セル。source / medium / campaign を1列に収める */
/**
 * 流入元の1セル。申込（registrations）とパートナー（partners）の両方で使う。
 * 🔴 どちらのテーブルも utm_source / utm_medium / utm_campaign の3列を持つので、
 *   行の型ではなく「UTM3列を持つもの」を受け取る形にして共用する（作り直さない）。
 */
interface UtmBearing {
  utm_source?: string | null;
  utm_medium?: string | null;
  utm_campaign?: string | null;
  /** 紹介パートナー専用リンク（/r/<code>）経由の申込。列未追加の環境では存在しない */
  referral_code?: string | null;
}

function UtmCell({ reg }: { reg: UtmBearing }) {
  const { utm_source: src, utm_medium: med, utm_campaign: camp } = reg;
  if (!src && !med && !camp) return <span style={{ color: '#999' }}>-</span>;
  return (
    <span>
      <span style={{ fontWeight: 700 }}>{src || '不明'}</span>
      {med ? <span style={{ color: '#666' }}>{` / ${med}`}</span> : null}
      {camp ? (
        <span style={{ display: 'block', fontSize: 11, color: '#E60012' }}>{camp}</span>
      ) : null}
    </span>
  );
}

/**
 * 流入元ごとの申込人数（campaign単位）。
 * 「Facebookの11/2の投稿が何人連れてきたか」を読むための表。
 * UTMが取れなかった申込は「不明」として最下段にまとめる。
 */
function UtmSummary({ regs, unitLabel = '申込', noteSuffix }: {
  regs: UtmBearing[];
  /** 「〜人数」「〜がありません」の語。パートナー一覧では「登録」にする */
  unitLabel?: string;
  /** 表の下の注記に足す文（テーブル固有の事情を書く） */
  noteSuffix?: string;
}) {
  if (regs.length === 0) return null;

  const map = new Map<string, { source: string; medium: string; campaign: string; count: number }>();
  let unknown = 0;
  for (const r of regs) {
    const src = r.utm_source || '';
    const med = r.utm_medium || '';
    const camp = r.utm_campaign || '';
    if (!src && !med && !camp) { unknown += 1; continue; }
    const key = `${src}|${med}|${camp}`;
    const cur = map.get(key);
    if (cur) cur.count += 1;
    else map.set(key, { source: src || '不明', medium: med || '-', campaign: camp || '-', count: 1 });
  }

  const rows = Array.from(map.values()).sort((a, b) =>
    b.count - a.count || a.source.localeCompare(b.source) || a.campaign.localeCompare(b.campaign)
  );
  const tracked = rows.reduce((a, b) => a + b.count, 0);

  return (
    <div style={{
      background: '#fff', border: '1px solid #eee', borderRadius: 8,
      padding: 16, marginBottom: 20,
    }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', flexWrap: 'wrap', gap: 8 }}>
        <h3 style={{ fontSize: 15, margin: 0 }}>流入元ごとの{unitLabel}人数</h3>
        <span style={{ fontSize: 12, color: '#666' }}>
          計測できた{unitLabel} {tracked}件 ／ 不明 {unknown}件（全{regs.length}件）
        </span>
      </div>

      {rows.length === 0 ? (
        <p style={{ fontSize: 13, color: '#999', margin: '10px 0 0' }}>
          まだ流入元付きの{unitLabel}がありません（UTM付きURLからの{unitLabel}で集計されます）。
        </p>
      ) : (
        <div style={{ overflowX: 'auto', marginTop: 10 }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
            <thead>
              <tr style={{ background: '#f7f7f7', textAlign: 'left' }}>
                <Th>流入元 (source)</Th>
                <Th>種別 (medium)</Th>
                <Th>投稿単位 (campaign)</Th>
                <Th>{unitLabel}人数</Th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i} style={{ borderTop: '1px solid #eee' }}>
                  <Td style={{ fontWeight: 700 }}>{r.source}</Td>
                  <Td style={{ color: '#666' }}>{r.medium}</Td>
                  <Td style={{ color: '#E60012' }}>{r.campaign}</Td>
                  <Td style={{ fontWeight: 700, whiteSpace: 'nowrap' }}>{r.count}人</Td>
                </tr>
              ))}
              {unknown > 0 && (
                <tr style={{ borderTop: '1px solid #eee', background: '#fafafa' }}>
                  <Td style={{ color: '#999' }}>不明</Td>
                  <Td style={{ color: '#999' }}>-</Td>
                  <Td style={{ color: '#999' }}>-</Td>
                  <Td style={{ fontWeight: 700, whiteSpace: 'nowrap' }}>{unknown}人</Td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
      <p style={{ fontSize: 11, color: '#999', margin: '8px 0 0' }}>
        ※ 「参加経路」列（本人申告）とは別の集計です。SNSアプリ内ブラウザでURLの ? 以降が落ちた場合は「不明」になります。
        {noteSuffix ? ` ${noteSuffix}` : ''}
      </p>
    </div>
  );
}

/** 掲載申し込みの処理状況。DBのCHECK制約と同じ4値 */
const LISTING_STATUS_LABELS: Record<string, string> = {
  new: '未対応',
  in_review: '確認中',
  approved: '承認',
  rejected: '見送り',
};
const LISTING_STATUS_COLORS: Record<string, string> = {
  new: '#E60012',
  in_review: '#D4A017',
  approved: '#27AE60',
  rejected: '#999999',
};

/**
 * 掲載申し込みタブ（申込書のWebフォームから届いた申込の一覧＋詳細）。
 *
 * 🔴 口座情報の扱いは AI生成結果と揃える:
 *   一覧は「銀行名 ****下4桁」のマスクのみ、詳細で全体を表示する。
 */
function ListingApplicationsPanel() {
  const [rows, setRows] = useState<ListingApplicationRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState('');
  const [detail, setDetail] = useState<ListingApplicationDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/admin/listing-applications');
      const data = await res.json();
      setRows(data.applications ?? []);
      setNotice(data.needsMigration ? data.error || '保存先テーブルが未作成です' : '');
    } catch {
      setNotice('取得に失敗しました');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const openDetail = async (id: string) => {
    setDetailLoading(true);
    try {
      const res = await fetch(`/api/admin/listing-applications?id=${id}`);
      const data = await res.json();
      setDetail(data.application ?? null);
    } finally {
      setDetailLoading(false);
    }
  };

  const changeStatus = async (id: string, status: string) => {
    setBusyId(id);
    try {
      const res = await fetch(`/api/admin/listing-applications?id=${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      });
      const result = await res.json();
      if (!res.ok || !result.ok) {
        alert(`更新に失敗しました: ${result.error || '不明なエラー'}`);
        return;
      }
      setRows(prev => prev.map(r => (r.id === id ? { ...r, status } : r)));
      setDetail(prev => (prev && prev.id === id ? { ...prev, status } : prev));
    } catch {
      alert('更新中にエラーが発生しました');
    } finally {
      setBusyId(null);
    }
  };

  /**
   * 掲載申込を1件だけ削除する（確認ダイアログあり・不可逆）。
   * 一括削除は意図的に用意していない（誤削除の巻き込みを構造的に防ぐ）。
   */
  const handleDelete = async (row: { id: string; company_name: string; created_at: string }) => {
    const confirmMsg =
      `この掲載申し込みを削除しますか？\n\n` +
      `会社名: ${row.company_name || '（未入力）'}\n` +
      `受付日時: ${formatJst(row.created_at)}\n\n` +
      `この操作は取り消せません。`;
    if (!window.confirm(confirmMsg)) return;

    setBusyId(row.id);
    try {
      const res = await fetch(`/api/admin/listing-applications?id=${encodeURIComponent(row.id)}`, {
        method: 'DELETE',
      });
      const result = await res.json();
      if (!res.ok || !result.ok) {
        alert(`削除に失敗しました: ${result.error || '不明なエラー'}`);
        return;
      }
      alert('掲載申し込みを削除しました。');
      setDetail(prev => (prev && prev.id === row.id ? null : prev));
      setRows(prev => prev.filter(r => r.id !== row.id));
    } catch {
      alert('削除中にエラーが発生しました');
    } finally {
      setBusyId(null);
    }
  };

  if (loading) return <div style={{ textAlign: 'center', padding: 40, color: '#999' }}>読み込み中...</div>;

  const statusSelect = (id: string, status: string) => (
    <select
      value={status || 'new'}
      disabled={busyId === id}
      onChange={e => changeStatus(id, e.target.value)}
      style={{
        padding: '5px 8px', borderRadius: 6, fontSize: 12,
        border: `1.5px solid ${LISTING_STATUS_COLORS[status || 'new'] ?? '#ddd'}`,
        color: LISTING_STATUS_COLORS[status || 'new'] ?? '#333',
        fontWeight: 'bold', background: '#fff', cursor: 'pointer',
      }}
    >
      {Object.entries(LISTING_STATUS_LABELS).map(([v, label]) => (
        <option key={v} value={v}>{label}</option>
      ))}
    </select>
  );

  return (
    <div>
      {notice && (
        <div style={{
          background: '#FFF8E1', border: '1px solid #E6D9A8', borderRadius: 8,
          padding: 16, marginBottom: 16, fontSize: 13,
        }}>
          ⚠️ {notice}
        </div>
      )}

      {detail ? (
        <div>
          <button onClick={() => setDetail(null)} style={{
            padding: '8px 16px', borderRadius: 6, border: '1px solid #ddd',
            background: '#fff', cursor: 'pointer', fontSize: 13, marginBottom: 16,
          }}>
            ← 一覧に戻る
          </button>
          {detailLoading ? (
            <div style={{ color: '#999' }}>読み込み中...</div>
          ) : (
            <div>
              <h2 style={{ fontSize: 20, margin: '0 0 4px' }}>{detail.company_name}</h2>
              <p style={{ color: '#999', fontSize: 13, margin: '0 0 16px' }}>
                受付日時: {formatJst(detail.created_at)}
                {detail.project_name ? ` ／ ${detail.project_name}` : ''}
              </p>

              <div style={{ display: 'flex', gap: 12, alignItems: 'center', marginBottom: 20 }}>
                <span style={{ fontSize: 13, color: '#666' }}>処理状況</span>
                {statusSelect(detail.id, detail.status)}
                <button
                  onClick={() => handleDelete(detail)}
                  disabled={busyId === detail.id}
                  style={{
                    marginLeft: 'auto',
                    padding: '9px 16px', borderRadius: 6, border: '1px solid #C0392B',
                    background: '#fff', color: '#C0392B', fontSize: 13,
                    cursor: busyId === detail.id ? 'default' : 'pointer',
                    opacity: busyId === detail.id ? 0.6 : 1,
                  }}
                >
                  {busyId === detail.id ? '処理中...' : 'この申し込みを削除'}
                </button>
              </div>

              <ListingSection title="申込者（会社）" rows={[
                ['会社名', detail.company_name],
                ['役職・氏名', detail.representative],
                ['郵便番号', detail.company_postal_code],
                ['住所', detail.company_address],
              ]} />
              <ListingSection title="プロジェクト担当者" rows={[
                ['氏名', detail.contact_name],
                ['電話番号', detail.contact_phone],
                ['メールアドレス', detail.contact_email],
                ['郵便番号', detail.contact_postal_code],
                ['住所', detail.contact_address],
              ]} />
              <ListingSection title="プロジェクト" rows={[
                ['プロジェクト名', detail.project_name],
                ['概要', detail.project_summary],
                ['主な販売予定品目', detail.selling_items],
                ['種類', detail.project_type],
                ['目標金額', detail.goal_amount ? `¥${Number(detail.goal_amount).toLocaleString()}` : ''],
                ['募集開始希望日', detail.recruit_start_hope],
                ['募集終了希望日', detail.recruit_end_hope],
                ['ページ作成・実施アドバイスサポート', detail.support_hope],
              ]} />

              {/* 🔴 口座情報は詳細画面のみ全体を表示する */}
              <div style={{
                background: '#FFF8E1', border: '1px solid #E6D9A8', borderRadius: 8,
                padding: 16, marginBottom: 16, fontSize: 13,
              }}>
                <div style={{ fontWeight: 'bold', marginBottom: 8 }}>プロジェクト資金 振込先</div>
                <div style={{ display: 'grid', gap: 4, fontFamily: 'monospace' }}>
                  <div>銀行名: {detail.bank_name || '—'}</div>
                  <div>支店名: {detail.bank_branch || '—'}</div>
                  <div>預金種別: {detail.bank_account_type || '—'}</div>
                  <div>口座番号: {detail.bank_account_number || '—'}</div>
                  <div>口座名義: {detail.bank_account_holder || '—'}</div>
                </div>
                <p style={{ color: '#8A6D1F', margin: '8px 0 0', fontSize: 12 }}>
                  ※ 通知メールには下4桁のみ記載しています（全体はこの画面でのみ確認できます）。
                </p>
              </div>

              <ListingSection title="その他" rows={[
                ['特記事項／特約事項', detail.remarks],
                ['代理店', detail.agency],
                ['規約同意', detail.agreed_terms ? '同意済み' : '未同意'],
              ]} />
            </div>
          )}
        </div>
      ) : rows.length === 0 ? (
        <div style={{ textAlign: 'center', padding: 40, color: '#999', fontSize: 14 }}>
          掲載申し込みはまだありません。
        </div>
      ) : (
        <div style={{ background: '#fff', borderRadius: 8, overflowX: 'auto', border: '1px solid #eee' }}>
          {/* 2026-12-17 t iku「見やすくしてください」→ 10列を5列にまとめ、列幅を固定した。
              以前は minWidth 1040 に10列を詰めていたため、会社名が1文字ずつ縦に折れていた。 */}
          <table style={{ width: '100%', minWidth: 880, borderCollapse: 'collapse', fontSize: 13, tableLayout: 'fixed' }}>
            <colgroup>
              <col style={{ width: 108 }} />
              <col style={{ width: 230 }} />
              <col />
              <col style={{ width: 118 }} />
              <col style={{ width: 96 }} />
            </colgroup>
            <thead style={{ background: '#f7f7f7', textAlign: 'left' }}>
              <tr>
                <th style={{ padding: '10px 12px', fontSize: 12, color: '#666', fontWeight: 600, whiteSpace: 'nowrap' }}>受付日時（JST）</th>
                <th style={{ padding: '10px 12px', fontSize: 12, color: '#666', fontWeight: 600 }}>会社名／担当者</th>
                <th style={{ padding: '10px 12px', fontSize: 12, color: '#666', fontWeight: 600 }}>プロジェクト</th>
                <th style={{ padding: '10px 12px', fontSize: 12, color: '#666', fontWeight: 600 }}>状況</th>
                <th style={{ padding: '10px 12px', fontSize: 12, color: '#666', fontWeight: 600 }}>操作</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(r => (
                <tr key={r.id} style={{ borderTop: '1px solid #eee', verticalAlign: 'top' }}>
                  <td style={{ padding: '12px' }}>
                    {formatJst(r.created_at) === '—' ? '—' : (
                      <>
                        <div style={{ whiteSpace: 'nowrap', lineHeight: 1.5 }}>{formatJst(r.created_at).slice(0, 10)}</div>
                        <div style={{ whiteSpace: 'nowrap', fontSize: 11, color: '#888', lineHeight: 1.5 }}>
                          {formatJst(r.created_at).slice(11)}
                        </div>
                      </>
                    )}
                  </td>
                  <td style={{ padding: '12px' }}>
                    <div style={{ fontWeight: 700, lineHeight: 1.5, wordBreak: 'break-word' }}>
                      {r.company_name || '—'}
                    </div>
                    <div style={{ marginTop: 2, fontSize: 12, color: '#555', lineHeight: 1.5 }}>
                      {r.contact_name || '—'}
                    </div>
                    {r.contact_email ? (
                      <div style={{ fontSize: 12, color: '#888', wordBreak: 'break-all', lineHeight: 1.5 }}>
                        {r.contact_email}
                      </div>
                    ) : null}
                  </td>
                  <td style={{ padding: '12px' }}>
                    {r.project_name ? (
                      <div
                        title={r.project_name}
                        style={{
                          display: '-webkit-box',
                          WebkitLineClamp: 2,
                          WebkitBoxOrient: 'vertical',
                          overflow: 'hidden',
                          lineHeight: 1.6,
                          whiteSpace: 'pre-line',
                          wordBreak: 'break-word',
                        }}
                      >
                        {r.project_name.replace(/\s*\n+\s*/g, ' ')}
                      </div>
                    ) : (
                      <div style={{ color: '#999' }}>—</div>
                    )}
                    <div style={{
                      marginTop: 6, fontSize: 12, color: '#666',
                      display: 'flex', flexWrap: 'wrap', gap: '2px 12px', lineHeight: 1.5,
                    }}>
                      <span>{r.project_type || '—'}</span>
                      <span>目標 {r.goal_amount ? `¥${Number(r.goal_amount).toLocaleString()}` : '—'}</span>
                      <span style={{ fontFamily: 'monospace' }}>{r.bank_masked || '—'}</span>
                    </div>
                  </td>
                  <td style={{ padding: '12px' }}>{statusSelect(r.id, r.status)}</td>
                  <td style={{ padding: '12px' }}>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                      <button onClick={() => openDetail(r.id)} style={{
                        padding: '6px 0', borderRadius: 6, border: '1px solid #E60012',
                        background: '#fff', color: '#E60012', cursor: 'pointer', fontSize: 12, fontWeight: 700,
                      }}>
                        表示
                      </button>
                      <button
                        onClick={() => handleDelete(r)}
                        disabled={busyId === r.id}
                        style={{
                          padding: '6px 0', borderRadius: 6, border: '1px solid #C0392B',
                          background: '#fff', color: '#C0392B', fontSize: 12, whiteSpace: 'nowrap',
                          cursor: busyId === r.id ? 'default' : 'pointer',
                          opacity: busyId === r.id ? 0.6 : 1,
                        }}
                      >
                        {busyId === r.id ? '処理中...' : '削除'}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

/** 詳細画面の区分ブロック。値が空の行は出さない */
function ListingSection({ title, rows }: { title: string; rows: [string, unknown][] }) {
  const filled = rows.filter(([, v]) => v !== null && v !== undefined && String(v) !== '');
  if (filled.length === 0) return null;
  return (
    <div style={{ marginBottom: 16 }}>
      <div style={{
        fontSize: 14, fontWeight: 'bold', color: '#E60012',
        borderBottom: '2px solid #E60012', paddingBottom: 6, marginBottom: 10,
      }}>
        {title}
      </div>
      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
        <tbody>
          {filled.map(([label, value]) => (
            <tr key={label} style={{ borderBottom: '1px solid #f2f2f2' }}>
              <th style={{
                textAlign: 'left', padding: '8px 12px 8px 0', color: '#666',
                fontWeight: 600, whiteSpace: 'nowrap', verticalAlign: 'top', width: 220,
              }}>
                {label}
              </th>
              <td style={{ padding: '8px 0', whiteSpace: 'pre-wrap' }}>{String(value)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

interface ListingApplicationRow {
  id: string;
  company_name: string;
  representative: string | null;
  contact_name: string | null;
  contact_email: string | null;
  contact_phone: string | null;
  project_name: string | null;
  project_type: string | null;
  goal_amount: number | null;
  status: string;
  created_at: string;
  /** 一覧では口座は「銀行名 ****下4桁」のマスク文字列のみ受け取る */
  bank_masked?: string | null;
}

interface ListingApplicationDetail extends ListingApplicationRow {
  company_postal_code: string | null;
  company_address: string | null;
  contact_postal_code: string | null;
  contact_address: string | null;
  project_summary: string | null;
  selling_items: string | null;
  recruit_start_hope: string | null;
  recruit_end_hope: string | null;
  support_hope: string | null;
  /** 詳細画面のみ全体を表示する */
  bank_name: string | null;
  bank_branch: string | null;
  bank_account_type: string | null;
  bank_account_number: string | null;
  bank_account_holder: string | null;
  remarks: string | null;
  agency: string | null;
  agreed_terms: boolean;
}

interface SurveyEventRow {
  id: string;
  title: string;
  event_date: string;
  duration_minutes: number | null;
  type: string;
}

/**
 * アンケートタブ（掲載説明会後アンケートの集計）。
 *
 *  - 説明会ごとに: 回答数 / 満足度平均 / 満足度の分布 / 設問2〜6の内訳 /
 *    自由記述の一覧（新しい順）/ CSV出力
 *  - 上部に「個別ミーティングを希望」した人の一覧（名前・メールがあれば併記）
 *
 * 🔴 取得できなかったときは「0件」と断定しない（理由を出す）。
 */
/** 紹介リンクタブ — パートナー別の申込数と、配布用の共有リンク */
function ReferralLinksPanel() {
  const [data, setData] = useState<ReferralStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [copiedKey, setCopiedKey] = useState('');

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/admin/referral-stats');
      const json = await res.json();
      if (!res.ok || !json.ok) {
        // 🔴 失敗を「0件」として描かない（数字が出せないときは数字を出さない）
        setData(null);
        setError(json.error || '紹介リンクの集計を取得できませんでした');
      } else {
        setData(json as ReferralStats);
      }
    } catch {
      setData(null);
      setError('紹介リンクの集計を取得できませんでした（通信エラー）');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const copy = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(''), 2000);
    } catch {
      // クリップボードAPIが使えない環境（http等）では手動コピーにフォールバック
      window.prompt('このリンクをコピーしてください', text);
    }
  };

  /** 件数の表示。null は「読めていない」ので 0 ではなく — を出す */
  const count = (n: number | null | undefined) => (n === null || n === undefined ? '—' : `${n}件`);

  return (
    <div>
      <div style={{ marginBottom: 16, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <div>
          <h2 style={{ fontSize: 18, fontWeight: 700, marginBottom: 4 }}>紹介リンク（パートナー別の申込数）</h2>
          <p style={{ fontSize: 13, color: '#666' }}>
            紹介パートナーの専用リンク（<code>/r/コード</code>）から申し込まれた件数です。リンク経由の申込は自動で紐付きます。
          </p>
        </div>
        <button onClick={load} disabled={loading} style={{ ...secondaryBtn, fontSize: 13 }}>
          {loading ? '読み込み中...' : '再読み込み'}
        </button>
      </div>

      {error && (
        <div style={{
          background: '#FDECEA', border: '1px solid #F5C6C6', borderRadius: 8,
          padding: 16, marginBottom: 16, fontSize: 13, color: '#B71C1C',
        }}>
          {error}
        </div>
      )}

      {loading && !data && <div style={{ textAlign: 'center', padding: 40, color: '#999' }}>読み込み中...</div>}

      {data && (
        <>
          {!data.columnAvailable && (
            <div style={{
              background: '#FFF8E1', border: '1px solid #FFE082', borderRadius: 8,
              padding: 16, marginBottom: 16, fontSize: 13, color: '#795548', lineHeight: 1.7,
            }}>
              <strong>申込数はまだ集計できません（データベースの列が未追加）。</strong><br />
              申込側の受け取りは実装済みで、リンクは今すぐ配布できます。集計用の列を追加すれば、以降の申込から数字が出ます。<br />
              <span style={{ color: '#999' }}>※ ここは「0件」ではありません。0件と区別して「—」で表示しています。</span>
            </div>
          )}

          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 20 }}>
            <div style={{ flex: '1 1 180px', background: '#f9f9f9', borderRadius: 8, padding: 16 }}>
              <div style={{ fontSize: 12, color: '#666', marginBottom: 4 }}>紹介経由の申込（合計）</div>
              <div style={{ fontSize: 24, fontWeight: 900 }}>{count(data.totals.applications)}</div>
            </div>
            <div style={{ flex: '1 1 180px', background: '#f9f9f9', borderRadius: 8, padding: 16 }}>
              <div style={{ fontSize: 12, color: '#666', marginBottom: 4 }}>紹介なし（通常の申込）</div>
              <div style={{ fontSize: 24, fontWeight: 900 }}>{count(data.totals.unassigned)}</div>
            </div>
            <div style={{ flex: '1 1 180px', background: '#f9f9f9', borderRadius: 8, padding: 16 }}>
              <div style={{ fontSize: 12, color: '#666', marginBottom: 4 }}>申込があったパートナー</div>
              <div style={{ fontSize: 24, fontWeight: 900 }}>{count(data.totals.withApplications)}</div>
            </div>
          </div>

          {data.partners.length === 0 ? (
            <EmptyState message="紹介パートナーの登録がまだありません。パートナー登録ページから登録すると、専用リンクが発行されます。" />
          ) : (
            <div style={{ overflowX: 'auto', maxWidth: '100%', WebkitOverflowScrolling: 'touch' }}>
              <table style={{ width: '100%', minWidth: 900, borderCollapse: 'collapse', fontSize: 13 }}>
                <thead>
                  <tr style={{ background: '#f5f5f5', textAlign: 'left' }}>
                    <Th>パートナー</Th>
                    <Th>紹介コード</Th>
                    <Th>共有リンク</Th>
                    <Th>申込数</Th>
                    <Th>直近の申込</Th>
                  </tr>
                </thead>
                <tbody>
                  {data.partners.map(p => (
                    <tr key={p.id} style={{ borderBottom: '1px solid #eee' }}>
                      <Td>
                        <div style={{ fontWeight: 700 }}>{p.name}</div>
                        <div style={{ fontSize: 11, color: '#999' }}>{p.organization || p.email || '-'}</div>
                      </Td>
                      <Td style={{ fontFamily: 'monospace', fontWeight: 700, color: '#27AE60', whiteSpace: 'nowrap' }}>
                        {p.code || '-'}
                      </Td>
                      <Td>
                        {p.shareUrl ? (
                          <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                            <code style={{ fontSize: 12, wordBreak: 'break-all' }}>{p.shareUrl}</code>
                            <button
                              onClick={() => copy(p.shareUrl as string, p.id)}
                              style={{ ...secondaryBtn, padding: '4px 10px', fontSize: 12 }}>
                              {copiedKey === p.id ? 'コピーしました' : 'コピー'}
                            </button>
                            <a href={p.shareUrl} target="_blank" rel="noopener noreferrer"
                              style={{ fontSize: 12, color: '#E60012' }}>
                              開く
                            </a>
                          </div>
                        ) : (
                          <span style={{ color: '#999' }}>コード未発行</span>
                        )}
                      </Td>
                      <Td style={{ fontWeight: 900, fontSize: 15, whiteSpace: 'nowrap' }}>{count(p.applications)}</Td>
                      <Td style={{ whiteSpace: 'nowrap', fontSize: 12, color: '#666' }}>
                        {p.lastAppliedAt ? new Date(p.lastAppliedAt).toLocaleString('ja-JP') : '—'}
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {data.unknownCodes.length > 0 && (
            <div style={{ marginTop: 20 }}>
              <h3 style={{ fontSize: 15, fontWeight: 700, marginBottom: 8 }}>未登録のコードからの申込</h3>
              <p style={{ fontSize: 12, color: '#666', marginBottom: 8 }}>
                パートナー一覧に無いコードで申込が記録されています（削除済みパートナー・入力の誤りなど）。消さずに残しています。
              </p>
              <table style={{ width: '100%', maxWidth: 560, borderCollapse: 'collapse', fontSize: 13 }}>
                <thead>
                  <tr style={{ background: '#f5f5f5', textAlign: 'left' }}>
                    <Th>コード</Th><Th>申込数</Th><Th>直近の申込</Th>
                  </tr>
                </thead>
                <tbody>
                  {data.unknownCodes.map(u => (
                    <tr key={u.code} style={{ borderBottom: '1px solid #eee' }}>
                      <Td style={{ fontFamily: 'monospace' }}>{u.code}</Td>
                      <Td>{u.count}件</Td>
                      <Td style={{ fontSize: 12, color: '#666' }}>
                        {u.lastAppliedAt ? new Date(u.lastAppliedAt).toLocaleString('ja-JP') : '—'}
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function SurveyPanel() {
  const [rows, setRows] = useState<SurveyResponseRow[]>([]);
  const [events, setEvents] = useState<SurveyEventRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [selectedEventId, setSelectedEventId] = useState('');
  // 回答ページの絶対URL（コピー用）。SSR時は空で、表示後に現在のホストを入れる
  const [origin, setOrigin] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setOrigin(window.location.origin);
  }, []);

  const surveyPath = selectedEventId ? `/survey?event=${encodeURIComponent(selectedEventId)}` : '/survey';
  const copySurveyUrl = async () => {
    const url = `${window.location.origin}${surveyPath}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt('このリンクをコピーしてください', url);
    }
  };

  const load = async () => {
    setLoading(true);
    setNotice('');
    setErrorMsg('');
    try {
      const res = await fetch('/api/admin/survey');
      const data = await res.json();
      if (data.needsMigration) {
        setNotice(data.error || '保存先テーブルが未作成です');
        setRows([]);
        setEvents([]);
        return;
      }
      if (!res.ok || data.error) {
        // 0件と取得失敗を区別する（「回答0件」と誤って断定しない）
        setErrorMsg(data.error || '取得に失敗しました');
        return;
      }
      setRows(data.responses ?? []);
      setEvents(data.events ?? []);
    } catch {
      setErrorMsg('取得に失敗しました');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const titleMap = new Map<string, string>(events.map((e) => [e.id, e.title]));
  const countsByEvent = new Map<string, number>();
  for (const r of rows) {
    if (!r.event_id) continue;
    countsByEvent.set(r.event_id, (countsByEvent.get(r.event_id) ?? 0) + 1);
  }

  const scoped = selectedEventId ? rows.filter((r) => r.event_id === selectedEventId) : rows;
  const summary = summarizeSurvey(scoped);
  const scopeLabel = selectedEventId ? titleMap.get(selectedEventId) ?? selectedEventId : '全イベント';

  const downloadCsv = () => {
    const csv = buildSurveyCsv(scoped, titleMap);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const stamp = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = `survey_${stamp}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  if (loading) return <div style={{ textAlign: 'center', padding: 40, color: '#999' }}>読み込み中...</div>;

  const distBlock = (title: string, d: Distribution[]) => (
    <div style={{ marginBottom: 18 }}>
      <div style={{ fontSize: 13, fontWeight: 700, color: '#1A2332', marginBottom: 8 }}>{title}</div>
      {d.map((row) => (
        <div key={row.key} style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6, fontSize: 13 }}>
          <span style={{ width: 96, flex: '0 0 auto', color: '#666' }}>{row.label}</span>
          <span style={{ flex: '1 1 auto', background: '#f0f0f0', borderRadius: 4, height: 10, overflow: 'hidden' }}>
            <span style={{ display: 'block', width: `${row.percent}%`, height: '100%', background: '#D4A017' }} />
          </span>
          <span style={{ width: 56, textAlign: 'right', flex: '0 0 auto' }}>{row.count}件</span>
        </div>
      ))}
    </div>
  );

  return (
    <div>
      {notice && (
        <div style={{
          background: '#FFF8E1', border: '1px solid #E6D9A8', borderRadius: 8,
          padding: 16, marginBottom: 16, fontSize: 13,
        }}>
          ⚠️ {notice}
        </div>
      )}
      {errorMsg && (
        <div style={{
          background: '#FFF5F5', border: '1px solid #FFD6D6', borderRadius: 8,
          padding: 16, marginBottom: 16, fontSize: 13, color: '#C0392B',
        }}>
          ⚠️ {errorMsg}（「回答0件」ではありません。再読み込みしてください）
        </div>
      )}

      {/* 2026-12-17 t iku「アンケートのリンクものせておいて」→ 回答ページへのリンクを常時表示。
          回答が0件のときも開けるよう、一覧の有無に関係なくここに置く。 */}
      <div style={{
        display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center',
        marginBottom: 14, fontSize: 13, lineHeight: 1.7,
      }}>
        <span style={{ color: '#666' }}>アンケート回答ページ（回答者に送るURL）:</span>
        <a
          href={surveyPath}
          target="_blank"
          rel="noopener noreferrer"
          style={{ color: '#E60012', fontWeight: 700, wordBreak: 'break-all' }}
        >
          {origin ? `${origin}${surveyPath}` : surveyPath}
        </a>
        <button
          type="button"
          onClick={copySurveyUrl}
          style={{
            padding: '4px 10px', borderRadius: 6, border: '1px solid #ddd',
            background: '#fff', color: '#666', fontSize: 12, cursor: 'pointer', whiteSpace: 'nowrap',
          }}
        >
          {copied ? 'コピーしました' : 'リンクをコピー'}
        </button>
      </div>

      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center', marginBottom: 20 }}>
        <select
          value={selectedEventId}
          onChange={(e) => setSelectedEventId(e.target.value)}
          style={{
            padding: '9px 12px', borderRadius: 6, border: '1px solid #ddd', fontSize: 13,
            background: '#fff', maxWidth: '100%',
          }}
        >
          <option value="">全イベント（{rows.length}件）</option>
          {events
            .filter((e) => (countsByEvent.get(e.id) ?? 0) > 0)
            .map((e) => (
              <option key={e.id} value={e.id}>
                {e.title}（{countsByEvent.get(e.id)}件）
              </option>
            ))}
        </select>
        <button onClick={downloadCsv} disabled={scoped.length === 0} style={{
          padding: '9px 16px', borderRadius: 6, border: 'none',
          background: scoped.length === 0 ? '#ccc' : '#E60012', color: '#fff', fontSize: 13,
          cursor: scoped.length === 0 ? 'default' : 'pointer',
        }}>
          CSV出力（{scoped.length}件）
        </button>
        <button onClick={load} style={{
          padding: '9px 16px', borderRadius: 6, border: '1px solid #ddd',
          background: '#fff', color: '#666', fontSize: 13, cursor: 'pointer',
        }}>
          再読み込み
        </button>
      </div>

      {rows.length === 0 ? (
        <EmptyState message="アンケートの回答はまだありません。" />
      ) : (
        <>
          {/* 個別ミーティング希望者（そのまま案内先に使える） */}
          <div style={{
            background: '#FFFDF5', border: '1px solid #F2E6B8', borderRadius: 8,
            padding: 16, marginBottom: 20,
          }}>
            <div style={{ fontSize: 15, fontWeight: 900, color: '#8A6D1F', marginBottom: 10 }}>
              🤝 個別ミーティングを希望した人（{summary.meetingRequests.length}件）
            </div>
            {summary.meetingRequests.length === 0 ? (
              <div style={{ fontSize: 13, color: '#999' }}>該当なし</div>
            ) : (
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                <thead>
                  <tr style={{ textAlign: 'left', color: '#666' }}>
                    <Th>回答日時（JST）</Th>
                    <Th>お名前</Th>
                    <Th>メールアドレス</Th>
                  </tr>
                </thead>
                <tbody>
                  {summary.meetingRequests.map((r) => (
                    <tr key={r.id} style={{ borderTop: '1px solid #F2E6B8' }}>
                      <td style={{ padding: '8px 12px', whiteSpace: 'nowrap' }}>{formatJstDateTime(r.created_at)}</td>
                      <td style={{ padding: '8px 12px' }}>{r.name || '—'}</td>
                      <td style={{ padding: '8px 12px' }}>{r.email || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            <p style={{ fontSize: 12, color: '#8A6D1F', margin: '8px 0 0' }}>
              ※ 名前・メールは任意のため、未入力の回答は「—」になります。
            </p>
          </div>

          <div style={{ fontSize: 14, color: '#666', marginBottom: 12 }}>
            集計対象: <strong style={{ color: '#1A2332' }}>{scopeLabel}</strong>（回答 {summary.total}件）
          </div>

          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 20 }}>
            <div style={{ flex: '1 1 160px', background: '#fff', border: '1px solid #eee', borderRadius: 8, padding: 16 }}>
              <div style={{ fontSize: 12, color: '#666' }}>回答数</div>
              <div style={{ fontSize: 26, fontWeight: 900, color: '#1A2332' }}>{summary.total}</div>
            </div>
            <div style={{ flex: '1 1 160px', background: '#fff', border: '1px solid #eee', borderRadius: 8, padding: 16 }}>
              <div style={{ fontSize: 12, color: '#666' }}>満足度 平均</div>
              <div style={{ fontSize: 26, fontWeight: 900, color: '#E60012' }}>
                {summary.satisfactionAvg === null ? '—' : summary.satisfactionAvg.toFixed(2)}
              </div>
            </div>
            <div style={{ flex: '1 1 160px', background: '#fff', border: '1px solid #eee', borderRadius: 8, padding: 16 }}>
              <div style={{ fontSize: 12, color: '#666' }}>分かりやすさ 平均</div>
              <div style={{ fontSize: 26, fontWeight: 900, color: '#1A2332' }}>
                {summary.clarityAvg === null ? '—' : summary.clarityAvg.toFixed(2)}
              </div>
            </div>
          </div>

          <div style={{ background: '#fff', border: '1px solid #eee', borderRadius: 8, padding: 20, marginBottom: 20 }}>
            {distBlock(`${SURVEY_QUESTION_LABELS.satisfaction}（1〜5）`, summary.satisfactionDist)}
            {distBlock(`${SURVEY_QUESTION_LABELS.clarity}（1〜5）`, summary.clarityDist)}
            {distBlock(SURVEY_QUESTION_LABELS.listing_intent, summary.listingIntentDist)}
            {distBlock(SURVEY_QUESTION_LABELS.wants_meeting, summary.wantsMeetingDist)}
            {distBlock(SURVEY_QUESTION_LABELS.wants_seminar, summary.wantsSeminarDist)}
            {distBlock(SURVEY_QUESTION_LABELS.interested_advisor, summary.interestedAdvisorDist)}
            {distBlock(SURVEY_QUESTION_LABELS.interested_operations, summary.interestedOperationsDist)}
            {distBlock(SURVEY_QUESTION_LABELS.wants_kamogashira_meetup, summary.wantsKamogashiraMeetupDist)}
            {distBlock(SURVEY_QUESTION_LABELS.wants_challenger_meetup, summary.wantsChallengerMeetupDist)}
          </div>

          {/* 自由記述（現在のUIでは収集していないが、列は残してあるため受け口として用意） */}
          <div style={{ background: '#fff', border: '1px solid #eee', borderRadius: 8, padding: 20 }}>
            <div style={{ fontSize: 14, fontWeight: 700, color: '#1A2332', marginBottom: 10 }}>
              ご意見・ご感想（自由記述）
            </div>
            {(() => {
              const comments = scoped
                .filter((r) => (r.comment ?? '').trim() !== '')
                .sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
              if (comments.length === 0) {
                return <div style={{ fontSize: 13, color: '#999' }}>自由記述の回答はありません。</div>;
              }
              return comments.map((r) => (
                <div key={r.id} style={{ borderTop: '1px solid #f2f2f2', padding: '10px 0', fontSize: 13 }}>
                  <div style={{ color: '#999', fontSize: 12, marginBottom: 4 }}>
                    {formatJstDateTime(r.created_at)}
                    {r.name ? ` ／ ${r.name}` : ''}
                  </div>
                  <div style={{ whiteSpace: 'pre-wrap' }}>{r.comment}</div>
                </div>
              ));
            })()}
          </div>
        </>
      )}
    </div>
  );
}

function TabButton({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button onClick={onClick} style={{
      padding: '10px 20px',
      border: 'none',
      borderBottom: active ? '3px solid #E60012' : '3px solid transparent',
      background: 'transparent',
      color: active ? '#E60012' : '#999',
      fontWeight: active ? 'bold' : 'normal',
      cursor: 'pointer',
      fontSize: 14,
    }}>
      {children}
    </button>
  );
}

function Th({ children }: { children: React.ReactNode }) {
  return <th style={{ padding: '10px 12px', fontSize: 12, color: '#666' }}>{children}</th>;
}

function Td({ children, style, title }: { children: React.ReactNode; style?: React.CSSProperties; title?: string }) {
  return <td style={{ padding: '10px 12px', ...style }} title={title}>{children}</td>;
}

function Input({ label, value, onChange, type = 'text' }: { label: string; value: string; onChange: (v: string) => void; type?: string }) {
  return (
    <div>
      <label style={{ fontSize: 12, color: '#666', display: 'block', marginBottom: 4 }}>{label}</label>
      <input type={type} value={value} onChange={e => onChange(e.target.value)}
        style={{ width: '100%', padding: '8px 10px', borderRadius: 4, border: '1px solid #ddd', fontSize: 14 }} />
    </div>
  );
}

function Select({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: { value: string; label: string }[] }) {
  return (
    <div>
      <label style={{ fontSize: 12, color: '#666', display: 'block', marginBottom: 4 }}>{label}</label>
      <select value={value} onChange={e => onChange(e.target.value)}
        style={{ width: '100%', padding: '8px 10px', borderRadius: 4, border: '1px solid #ddd', fontSize: 14 }}>
        {options.map(opt => (
          <option key={opt.value} value={opt.value}>{opt.label}</option>
        ))}
      </select>
    </div>
  );
}

function EmptyState({ message }: { message: string }) {
  return (
    <div style={{
      textAlign: 'center',
      padding: 40,
      color: '#999',
      background: '#f9f9f9',
      borderRadius: 8,
      fontSize: 14,
    }}>
      {message}
    </div>
  );
}
