'use client';

import { useEffect, useState } from 'react';
import Image from 'next/image';
import { preferredSlotRange } from '@/lib/event-format';
import { ADVISOR_ACADEMY_FEE } from '@/lib/reward-calc';
import '@/styles/kamo-icons.css';
import '@/styles/partner-session-announce.css';
import SiteHeader from '@/components/SiteHeader';
import LegalFooter from '@/components/LegalFooter';
import {
  PSA_STATS_SCOPE,
  PSA_STATS_TOTAL_COUNT,
  PSA_STATS_TOTAL_RAISED,
  PSA_STATS_KAMO_COUNT,
  PSA_STATS_KAMO_RAISED,
  PSA_STATS_KAMO_RATE,
  PSA_STATS_PAST_NOTE,
} from '@/lib/partner-session-stats';

export default function PartnerSessionAnnouncePage() {
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState('');
  // SSRとクライアントで日付がずれるとhydration不一致になるため、マウント後に設定
  const [slotRange, setSlotRange] = useState<{ min: string; max: string }>({ min: '', max: '' });
  useEffect(() => { setSlotRange(preferredSlotRange()); }, []);

  useEffect(() => {
    const handler = (e: Event) => {
      const a = e.target as HTMLAnchorElement;
      if (a.tagName === 'A' && a.getAttribute('href')?.startsWith('#')) {
        const target = document.querySelector(a.getAttribute('href')!);
        if (target) { e.preventDefault(); target.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
      }
    };
    document.addEventListener('click', handler);
    return () => document.removeEventListener('click', handler);
  }, []);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    const formData = new FormData(e.currentTarget);
    const data: Record<string, string> = {};
    formData.forEach((v, k) => { data[k] = v as string; });
    try {
      const res = await fetch('/api/apply-partner-session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || '申込に失敗しました');
      }
      setSubmitted(true);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : '申込に失敗しました');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <SiteHeader current="/partner-session-announce" cta={{ href: '#apply', label: '今すぐ申し込む' }} />

      <section className="hero">
        <div className="container">
          <div className="hero-inner">
            <div className="hero-badge"><span className="hero-badge-dot"></span>1対1の個別説明会・目安60分・参加費無料</div>
            <h1 className="hero-h1-lead"><span className="gold">挑戦者</span>をあなたのスキルで<br className="br-sp" /><span className="gold">ステージアップ！</span><br />KAMOファンディング<br />パートナーシップ個別説明会（1対1）</h1>
            <p className="hero-sub">紹介するだけ、伴走する、がっつり関わる — あなたの関わり方に合わせた3つのプログラム。<br />どれからでも始められる、KAMOファンディングのパートナーシップ制度。</p>
            <a href="#apply" className="hero-cta">無料で申し込む →</a>
            <dl className="hero-spec">
              <div><dt>形式</dt><dd>オンライン（Zoom）</dd></div>
              <div><dt>所要時間</dt><dd>60分</dd></div>
              <div><dt>参加費</dt><dd>¥0</dd></div>
              <div><dt>内容</dt><dd>3プログラム一堂に</dd></div>
            </dl>
          </div>
        </div>
      </section>

      <section className="venue-photo">
        <div className="container">
          <div className="venue-photo-frame">
            <Image
              src="/partner-session-hero.jpg"
              alt="パートナーシッププログラム説明会の様子"
              width={1600}
              height={899}
              priority
              sizes="(max-width: 768px) 100vw, (max-width: 1200px) 90vw, 1100px"
              style={{ width: '100%', height: 'auto', display: 'block' }}
            />
          </div>
        </div>
      </section>

      {/* 実績（数値・文言は src/lib/partner-session-stats.ts の定数のみ。直書きしない） */}
      <section className="results" id="results">
        <div className="container">
          <p className="sec-eyebrow">01 — RESULTS</p>
          <h2 className="results-h2">支援<span className="accent">実績</span></h2>
          <p className="results-main">
            <span className="results-scope">{PSA_STATS_SCOPE}</span>
            <strong>{PSA_STATS_TOTAL_COUNT}</strong>／支援総額 <strong>{PSA_STATS_TOTAL_RAISED}</strong>
          </p>
          <p className="results-kamo">（KAMOファンディング単独では<span className="psa-nb">{PSA_STATS_KAMO_COUNT}・{PSA_STATS_KAMO_RAISED}</span>、目標達成率<span className="psa-nb">{PSA_STATS_KAMO_RATE}</span>）</p>
          <p className="results-past">{PSA_STATS_PAST_NOTE}</p>
        </div>
      </section>

      <section className="programs" id="programs">
        <div className="container">
          <div className="programs-title">
            <p className="sec-eyebrow">02 — PROGRAM</p>
            <h2>3つの<span className="accent">プログラム</span></h2>
            <p className="sec-lead">参入ハードルに合わせて選べる3つのパートナータイプ。</p>
          </div>
          <div className="programs-grid">
            <div className="program-card green">
              <div className="num">PROGRAM A</div>
              <h3>紹介パートナー</h3>
              <div className="reward">対象額の2%<span style={{display:'block',fontSize:'13px',fontWeight:400,opacity:0.9,marginTop:'6px',lineHeight:1.7}}>対象額＝総支援金額ー手数料ー消費税<br />募集終了時に明細発行・翌々月末入金</span></div>
              <p>クラファン掲載候補を紹介するだけ。ネットワークを活かす。</p>
              <span className="barrier barrier-low">登録のみ・無料</span>
            </div>
            <div className="program-card red">
              <div className="num">PROGRAM B</div>
              <h3>認定アドバイザー</h3>
              <div className="reward">KAMO手数料の20%＋コンサル¥30k〜100k</div>
              {/* 受講料は ADVISOR_ACADEMY_FEE（2026-12-14 220,000円）から取る。サポーター研修の128,000円とは別商品 */}
              <p>全6回の養成講座でプロに。受講料¥{ADVISOR_ACADEMY_FEE.toLocaleString('ja-JP')}。</p>
              <span className="barrier barrier-high">養成講座修了</span>
            </div>
            <div className="program-card gold">
              <div className="num">PROGRAM C</div>
              <h3>KAMOファンディングの作業をサポートで成果報酬を受け取ろう</h3>
              <div className="reward">コミュニティ特典＋成果報酬</div>
              <p>PR・事務局でプロジェクトを伴走サポート</p>
              <span className="barrier barrier-mid">個別説明会</span>
            </div>
          </div>
        </div>
      </section>

      <section className="comparison" id="comparison">
        <div className="container">
          <div className="comparison-title"><p className="sec-eyebrow">03 — COMPARISON</p><h2>3プログラム<span className="accent">比較表</span></h2></div>
          <div className="table-wrap">
            <table className="ctable">
              <thead>
                <tr><th>項目</th><th>紹介パートナー</th><th>認定アドバイザー</th><th>プロジェクトサポーター</th></tr>
              </thead>
              <tbody>
                <tr><td><strong>役割</strong></td><td>掲載候補を紹介</td><td>企画〜支援フルサポート</td><td>PR・集客支援</td></tr>
                <tr><td><strong>報酬</strong></td><td>対象額の2%<span style={{display:'block',fontSize:'12.5px',color:'#666',marginTop:'2px'}}>総支援金額ー手数料ー消費税</span></td><td>KAMO手数料20%＋コンサル</td><td>コミュニティ特典＋成果報酬</td></tr>
                <tr><td><strong>ハードル</strong></td><td>登録のみ（無料）</td><td>養成講座（¥{ADVISOR_ACADEMY_FEE.toLocaleString('ja-JP')}）</td><td>個別説明会</td></tr>
                <tr><td><strong>こんな方に</strong></td><td>掲載候補を紹介したい方</td><td>企画から支援まで関わりたい専門家</td><td>PR・事務局でプロジェクトを伴走サポート。成果報酬あり。※SNS発信、スケジュール管理、裏方業務得意な方！求む！</td></tr>
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="schedule" id="schedule">
        <div className="container">
          <div className="schedule-title"><p className="sec-eyebrow">04 — SCHEDULE</p><h2>個別説明会<span className="accent">（1対1）</span></h2></div>
          <div className="session-card">
            <div className="session-card-icon"><span className="kamo-icon kamo-icon-calendar"></span></div>
            <p className="session-card-title">ご希望の日時をお知らせください。</p>
            <p className="session-card-body">担当者より個別に日程調整のご連絡をします。</p>
            <ul className="session-card-points">
              <li>所要時間の目安 <strong>60分</strong></li>
              <li>オンライン（Zoom）</li>
              <li>参加費 <strong>¥0</strong></li>
            </ul>
            <a href="#apply" className="session-card-cta">希望日時を送る →</a>
          </div>
          <p className="session-note">※ お申込み後、ご希望日時を確認のうえ担当者よりご連絡します</p>
        </div>
      </section>

      <section className="cta-banner">
        <div className="container">
          <h2>あなたの関わり方に合わせて選べる</h2>
          <p>まずは1対1の個別説明会で、3つのプログラムを知ってください。</p>
          <a href="#apply" className="hero-cta">個別説明会に申し込む →</a>
        </div>
      </section>

      <section className="form-section" id="apply">
        <div className="container">
          <div className="form-card">
            <p className="sec-eyebrow">05 — ENTRY</p>
            <h2>パートナーシップ<span className="accent">個別説明会</span>に申し込む</h2>
            <p className="form-sub">1対1の個別説明会（目安60分・オンライン／Zoom・無料）です。ご希望の日時をお知らせください。担当者より個別に日程調整のご連絡をします。</p>
            {submitted ? (
              <div style={{textAlign:'center',padding:'48px 24px'}}>
                <div className="kamo-icon kamo-icon-check-lg" style={{width:'48px',height:'48px',marginBottom:'16px'}}></div>
                <h3 style={{fontSize:'24px',fontWeight:900,marginBottom:'8px'}}>申込完了！</h3>
                <p style={{color:'#666',fontSize:'16px'}}>確認メールを送信しました。ご希望日時を確認のうえ、担当者より日程確定のご連絡をします。</p>
              </div>
            ) : (
              <form onSubmit={handleSubmit}>
                <div className="form-row">
                  <div className="form-group"><label>お名前 <span className="required">必須</span></label><input type="text" name="name" required placeholder="鴨頭 太郎" /></div>
                  <div className="form-group"><label>メールアドレス <span className="required">必須</span></label><input type="email" name="email" required placeholder="example@email.com" /></div>
                </div>
                <div className="form-row">
                  <div className="form-group"><label>会社名・団体名</label><input type="text" name="company" placeholder="株式会社〇〇" /></div>
                  <div className="form-group"><label>職業・専門分野</label><input type="text" name="profession" placeholder="税理士 / コンサルタント / etc" /></div>
                </div>
                <div className="form-group">
                  <label>興味のあるプログラム <span className="required">必須</span></label>
                  <select name="program_interest" required>
                    <option value="">選択してください</option>
                    <option value="partner">紹介パートナー（登録だけ）</option>
                    <option value="advisor">認定アドバイザー養成講座</option>
                    <option value="supporter">プロジェクトサポーター</option>
                    <option value="all">すべて聞いてから決めたい</option>
                  </select>
                </div>
                <div className="form-row">
                  <div className="form-group"><label>ご希望日時：第1希望 <span className="required">必須</span></label><input type="datetime-local" name="preferred_slot_1" required step={1800} min={slotRange.min || undefined} max={slotRange.max || undefined} /></div>
                  <div className="form-group"><label>ご希望日時：第2希望</label><input type="datetime-local" name="preferred_slot_2" step={1800} min={slotRange.min || undefined} max={slotRange.max || undefined} /></div>
                  <p style={{ gridColumn: '1 / -1', fontSize: '14px', color: '#666', margin: '-4px 0 8px', lineHeight: '1.7' }}>※ 翌日以降の日時をカレンダーからお選びください（30分刻み）。<strong>10:00〜21:00</strong> の間でご希望いただけると調整がスムーズです。</p>
                </div>
                <div className="form-group"><label>質問・メッセージ（任意）</label><textarea name="message" placeholder="個別説明会で聞きたいこと等があれば"></textarea></div>
                {error && <p style={{color:'#E60012',fontSize:'14px',marginBottom:'12px'}}>{error}</p>}
                <button type="submit" className="form-submit" disabled={submitting} style={submitting ? {opacity:0.7} : {}}>{submitting ? '送信中...' : '申し込む →'}</button>
                <p className="form-note">※ 申込後に確認メールが自動送信されます<br />※ ご希望日時を確認のうえ、担当者より日程確定のご連絡をします<br />※ 個人情報は本説明会の運営目的のみに使用します</p>
              </form>
            )}
          </div>
        </div>
      </section>

      <footer className="footer"><div className="container">&copy; 2026 KAMO FUNDING. All rights reserved.<LegalFooter /></div></footer>

      {/* スマホのみ：スクロール中も申込ボタンに届く追従バー */}
      <div className="sticky-cta"><a href="#apply">無料で申し込む →</a></div>
    </>
  );
}
