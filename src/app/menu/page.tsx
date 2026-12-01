import type { Metadata } from 'next';
import '@/styles/menu.css';
import SiteHeader from '@/components/SiteHeader';
import LegalFooter from '@/components/LegalFooter';
import StatsBanner from '@/components/StatsBanner';

export const metadata: Metadata = {
  title: 'サービスメニュー｜KAMOファンディング',
  description:
    'KAMOファンディングで利用できるサービスを目的別にまとめたメニューです。クラウドファンディングのご相談・掲載申し込み・無料説明会・AIツール・セミナー・パートナー／サポーター登録・お問い合わせへのリンクを1ページに集めています。',
  openGraph: {
    title: 'サービスメニュー｜KAMOファンディング',
    description:
      'クラウドファンディングのご相談から掲載・セミナー・パートナーまで。目的別にサービスをまとめました。',
  },
};

/**
 * /menu — サービスメニュー（サイト内の全サービスを目的別に1ページへ集約）
 *
 * 2026-12-01 t iku指示:「メニューページを追加してください」で新設。
 * どのページもヘッダー／フッターからは個別にしか辿れず、初めて来た人が
 * 「何ができるサイトなのか」を一望できる場所が無かったため。
 *
 * 🔴 掲載するのは**実際に公開しているページだけ**（リンク切れを作らない）。
 *    新しいページを公開したらこの1ファイルにカードを足す。
 * 🔴 数値（実績）は StatsBanner / site-stats.ts が正。ここに直書きしない。
 */
interface MenuItem {
  href: string;
  title: string;
  desc: string;
  /** 外部サイトへ飛ぶ場合に true */
  external?: boolean;
}

interface MenuSection {
  id: string;
  label: string;
  heading: string;
  lead: string;
  items: MenuItem[];
}

const SECTIONS: MenuSection[] = [
  {
    id: 'start',
    label: '挑戦したい方',
    heading: 'クラウドファンディングを始める',
    lead: '企画がまだ固まっていなくても大丈夫です。相談から掲載まで、順番に進められます。',
    items: [
      {
        href: '/consult',
        title: 'クラファン事業資金づくり診断（無料45分）',
        desc: 'あなたの企画で資金がつくれるのか、いくら集められるのかを45分で診断します。',
      },
      {
        href: '/apply-listing',
        title: '掲載申し込み',
        desc: 'KAMOファンディングへの掲載を申し込むフォームです。',
      },
      {
        href: '/seminar-info',
        title: '掲載説明会（無料・月2回）',
        desc: '掲載の流れ・手数料・スケジュールを説明会でまとめてご案内します。',
      },
      {
        href: '/ai-tool',
        title: 'AIクラファンページ作成ツール',
        desc: 'いくつかの質問に答えるだけで、掲載ページの下書きをAIが作ります。',
      },
    ],
  },
  {
    id: 'learn',
    label: '学びたい方',
    heading: '事例を見る・セミナーで学ぶ',
    lead: '実際に支援を集めた企画と、その作り方を公開しています。',
    items: [
      {
        href: '/success',
        title: '成功事例',
        desc: 'KAMOファンディングで支援を集めた企画を、分野別に紹介しています。',
      },
      {
        href: '/seminar',
        title: 'セミナー日程・お申し込み',
        desc: 'オンラインセミナーとリアルセミナーの日程をまとめて確認・申し込みできます。',
      },
      {
        href: '/real-seminar',
        title: 'リアルセミナー＆懇親会',
        desc: 'クラファン成功のプロの直接指導と、サイト運営者・挑戦者との交流会。',
      },
      {
        href: '/ai-seminar',
        title: 'AI時代のクラウドファンディング活用セミナー',
        desc: 'AIを使って企画づくりとページ作成を進めるオンラインセミナーです。',
      },
    ],
  },
  {
    id: 'partner',
    label: '関わりたい方',
    heading: 'パートナー・サポーターとして関わる',
    lead: '紹介や支援のかたちで、挑戦する人を応援する仕組みがあります。',
    items: [
      {
        href: '/partners',
        title: 'パートナー登録',
        desc: 'クラファンの紹介パートナーとして登録できます。登録は無料です。',
      },
      {
        href: '/partner-session',
        title: 'パートナーシップ個別説明会',
        desc: 'パートナー制度の内容と報酬の仕組みを、個別にご説明します。',
      },
      {
        href: '/supporters',
        title: 'サポーター登録',
        desc: '支援者として企画を応援したい方はこちらから登録できます。',
      },
    ],
  },
  {
    id: 'info',
    label: '知りたい方',
    heading: '運営情報・お問い合わせ',
    lead: '運営会社やご質問・取材の窓口はこちらです。',
    items: [
      {
        href: '/company',
        title: '運営会社',
        desc: 'KAMOファンディングの運営会社と、運営業務の委託先を掲載しています。',
      },
      {
        href: '/contact',
        title: '質問・問い合わせ・取材依頼',
        desc: 'サービスについてのご質問、取材・メディア掲載のご依頼はこちらから。',
      },
    ],
  },
];

export default function MenuPage() {
  return (
    <div className="menu-page">
      <SiteHeader current="/menu" />

      <section className="menu-hero">
        <div className="menu-container">
          <div className="menu-hero-badge">サービスメニュー</div>
          <h1>
            KAMOファンディングで
            <br className="menu-sp-br" />
            <span className="gold">できること</span>一覧
          </h1>
          <p>
            クラウドファンディングを始めたい方も、学びたい方も、応援したい方も。
            <br className="menu-sp-br" />
            目的に合うページをここから選べます。
          </p>
        </div>
      </section>

      <div className="menu-stats">
        <div className="menu-container">
          <StatsBanner />
        </div>
      </div>

      {SECTIONS.map((section, i) => (
        <section
          className={`menu-section${i % 2 === 1 ? ' is-tinted' : ''}`}
          id={section.id}
          key={section.id}
        >
          <div className="menu-container">
            <div className="menu-section-head">
              <p className="menu-section-label">{section.label}</p>
              <h2>{section.heading}</h2>
              <p className="menu-section-lead">{section.lead}</p>
            </div>

            <div className="menu-grid">
              {section.items.map((item, n) => (
                <a
                  className="menu-card"
                  href={item.href}
                  key={item.href}
                  {...(item.external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
                >
                  <span className="menu-card-num">{String(n + 1).padStart(2, '0')}</span>
                  <h3>{item.title}</h3>
                  <p>{item.desc}</p>
                  <span className="menu-card-go">このページを見る →</span>
                </a>
              ))}
            </div>
          </div>
        </section>
      ))}

      <section className="menu-cta">
        <div className="menu-container">
          <h2>まずは無料の診断から</h2>
          <p>
            企画がまだ言葉になっていなくても大丈夫です。
            <br className="menu-sp-br" />
            45分の無料診断で、資金づくりの見通しをお伝えします。
          </p>
          <a className="menu-cta-btn" href="/consult">
            クラファン事業資金づくり診断（無料45分）を予約する
          </a>
        </div>
      </section>

      <div className="footer">
        &copy; 2026 KAMO FUNDING. All rights reserved.
        <LegalFooter />
      </div>
    </div>
  );
}
