import '@/styles/supporter-register.css';
import '@/styles/listing-apply.css';
import '@/styles/contact.css';
import SiteHeader from '@/components/SiteHeader';
import LegalFooter from '@/components/LegalFooter';

/**
 * メンターの紹介依頼ページ（/contact?topic=mentor）の準備中画面。
 *
 * 2026-12-05 t iku指示: メンター一覧と同じく「紹介依頼ページも準備中」。
 * 一覧のメンバーはダミー（写真・仮名）で、紹介できる実データが確定していないため、
 * 依頼の受付は開けない。代わりに個別の無料相談（/consult）へ案内する。
 * 受付を再開するときは page.tsx の分岐を外せば、以前のフォーム（ContactForm の
 * mentorTopic）にそのまま戻せる。
 */
export default function MentorReferralPreparing() {
  return (
    <div className="contact-page">
      <SiteHeader current="/contact" />

      <section className="hero">
        <div className="container">
          <div className="hero-badge">メンターの紹介依頼</div>
          <h1>
            メンターの紹介依頼は<span className="gold">準備中です</span>
          </h1>
          <p>
            現在、メンター一覧と紹介依頼の受付を準備しています。
            <br />
            公開まで今しばらくお待ちください。
          </p>
        </div>
      </section>

      <section className="form-section" id="contact">
        <div className="container">
          <div className="form-card">
            <div className="success-state">
              <h3>メンターへの個別相談について</h3>
              <p>
                掲載メンバーの顔写真・プロフィールは確定次第、順次公開します。「この分野の専門家に相談したい」というご希望は、個別の無料相談（オンライン45分）でうかがえます。
              </p>
              <p>
                <a className="contact-back-cta" href="/consult">
                  無料相談を申し込む →
                </a>
              </p>
              <p className="contact-back">
                その他のご質問・お問い合わせは <a href="/contact">こちらのフォーム</a> から
              </p>
            </div>
          </div>
        </div>
      </section>

      <LegalFooter />
    </div>
  );
}
