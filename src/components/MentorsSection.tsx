import '@/styles/mentors.css';
import { MAIN_MENTORS, SUB_MENTORS, type Mentor } from '@/lib/mentors';

/**
 * トップページ「アドバイザーで働きたい」「スタートアップEXPOに出展したい」の
 * 2カードのすぐ下に置く、挑戦者サポートメンター一覧。
 *
 * 🔴 2026-12-03 t iku承認モックアップのとおりに実装（紺の帯・白カード）。
 *    ヘッダーにメンターのリンクは追加しない（t iku明示）。
 *    データは src/lib/mentors.ts の1ファイルに集約。
 */

function MainMentorCard({ mentor }: { mentor: Mentor }) {
  return (
    <li className="tlp-mentor">
      <div className="tlp-mentor-photo">
        <span className="tlp-mentor-dummy">ダミー</span>
        <img
          src={mentor.photo}
          alt=""
          width={400}
          height={500}
          loading="lazy"
          decoding="async"
        />
      </div>
      <div className="tlp-mentor-body">
        <span className="tlp-mentor-chip">{mentor.title}</span>
        <span className="tlp-mentor-affiliation">{mentor.affiliation}</span>
        <h3 className="tlp-mentor-name">{mentor.name}</h3>
        <p className="tlp-mentor-profile">{mentor.profile}</p>
      </div>
    </li>
  );
}

function SubMentorCard({ mentor }: { mentor: Mentor }) {
  return (
    <li className="tlp-submentor">
      <div className="tlp-submentor-photo">
        <img
          src={mentor.photo}
          alt=""
          width={120}
          height={120}
          loading="lazy"
          decoding="async"
        />
      </div>
      <div className="tlp-submentor-body">
        <span className="tlp-submentor-tags">
          <span className="tlp-submentor-chip">{mentor.title}</span>
          <span className="tlp-submentor-dummy">ダミー</span>
        </span>
        <span className="tlp-submentor-affiliation">{mentor.affiliation}</span>
        <h3 className="tlp-submentor-name">{mentor.name}</h3>
        <p className="tlp-submentor-note">{mentor.profile}</p>
      </div>
    </li>
  );
}

export default function MentorsSection() {
  return (
    <section className="tlp-mentors" id="mentors" aria-label="挑戦者サポートメンター一覧">
      <div className="tlp-inner">
        <p className="tlp-eyebrow tlp-mentors-eyebrow">MENTORS</p>
        <h2 className="tlp-h2 tlp-mentors-h2">挑戦者サポートメンター一覧</h2>
        <p className="tlp-mentors-status">
          <span className="tlp-mentors-status-label">現在調整中</span>
          <span className="tlp-mentors-status-text">写真・氏名・プロフィールはダミーです</span>
        </p>
        <p className="tlp-mentors-sub">
          <span className="tlp-mentors-sub-dot" aria-hidden="true">・</span>
          ご紹介できる専門家
          <span className="tlp-mentors-sub-dot" aria-hidden="true">・</span>
        </p>
        <p className="tlp-mentors-lead">
          法務・資金調達・販売促進・AI活用まで、クラウドファンディングの挑戦者がつまずきやすいポイントに強い
          <br className="tlp-mentors-br" />
          専門家をそろえました。必要なときに、あなたの企業に合うメンターを無料でご紹介します。
        </p>

        <div className="tlp-mentors-group">
          <div className="tlp-mentors-group-head">
            <span className="tlp-mentors-group-label">MAIN MENTORS</span>
            <span className="tlp-mentors-group-title">メインメンター</span>
            <span className="tlp-mentors-group-count">8名</span>
            <span className="tlp-mentors-group-line" aria-hidden="true" />
          </div>
          <ul className="tlp-mentors-main">
            {MAIN_MENTORS.map((mentor) => (
              <MainMentorCard mentor={mentor} key={mentor.id} />
            ))}
          </ul>
        </div>

        <div className="tlp-mentors-group">
          <div className="tlp-mentors-group-head">
            <span className="tlp-mentors-group-label">SUB MENTORS</span>
            <span className="tlp-mentors-group-title">サブメンター</span>
            <span className="tlp-mentors-group-count">10名</span>
            <span className="tlp-mentors-group-line" aria-hidden="true" />
          </div>
          <ul className="tlp-mentors-sub">
            {SUB_MENTORS.map((mentor) => (
              <SubMentorCard mentor={mentor} key={mentor.id} />
            ))}
          </ul>
        </div>

        {/* 2026-12-17 t iku指示: ダミーと「現在調整中」がはっきりわかるようにする */}
        <p className="tlp-mentors-wip">
          ※ <strong>現在調整中</strong>です。掲載メンバーの顔写真・氏名・プロフィールはダミー（サンプル）で、実在の人物ではありません。
          <br className="tlp-mentors-br" />
          正式なメンバーが確定次第、順次更新します。
        </p>

        {/* 2026-12-04 t iku指示: 毎月のオンライン面談＝スタートアップEXPOへ */}
        <a
          className="tlp-mentors-expo"
          href="https://foex.online/startup/"
          target="_blank"
          rel="noopener noreferrer"
        >
          <span className="tlp-mentors-expo-media">
            <img src="/lp/card4-expo.jpg" alt="スタートアップEXPO" width={344} height={192} loading="lazy" />
          </span>
          <span className="tlp-mentors-expo-body">
            <span className="tlp-mentors-expo-text">
              サポートメンターに直接会える！スタートアップEXPO
              <br className="tlp-mentors-br" />
              オンライン相談会は毎月第4金曜の19時〜です！
              <br className="tlp-mentors-br" />
              ★ご興味ある方！メンター立候補の方はぜひ！登録を！
            </span>
            <span className="tlp-mentors-expo-arrow" aria-hidden="true">→</span>
          </span>
        </a>

        <div className="tlp-mentors-footer">
          <ol className="tlp-mentors-steps">
            <li className="tlp-mentors-step">
              <span className="tlp-mentors-step-no" aria-hidden="true">01</span>
              <span className="tlp-mentors-step-text">一覧から選ぶ</span>
            </li>
            <li className="tlp-mentors-step">
              <span className="tlp-mentors-step-no" aria-hidden="true">02</span>
              <span className="tlp-mentors-step-text">フォームで申し込む</span>
            </li>
            <li className="tlp-mentors-step">
              <span className="tlp-mentors-step-no" aria-hidden="true">03</span>
              <span className="tlp-mentors-step-text">担当よりご連絡</span>
            </li>
          </ol>

          <p className="tlp-mentors-note">
            「この分野の専門家に相談したい」だけでも大丈夫です。ご希望をうかがったうえで、相性のよい
            <br className="tlp-mentors-br" />
            メンターをご紹介します。
          </p>

          <a className="tlp-mentors-cta" href="/contact?topic=mentor#mentor">
            サポートメンターのご紹介はこちらから！
            <span className="tlp-mentors-cta-arrow" aria-hidden="true">→</span>
          </a>
          <p className="tlp-mentors-cta-note">お問い合わせページが開きます ／ 無料・オンライン45分</p>

          {/* 2026-12-18 t iku指示: メンター応募の導線。上（紹介CTA）と入れ替えて下に、控えめに */}
          <div className="tlp-mentors-recruit">
            <p className="tlp-mentors-recruit-label">RECRUIT</p>
            <p className="tlp-mentors-recruit-title">★メンターでお役立ちできる方の応募お待ちしております！</p>
            <a className="tlp-mentors-recruit-cta" href="/contact?topic=mentor-recruit">
              お問い合わせはこちら
              <span className="tlp-mentors-recruit-arrow" aria-hidden="true">→</span>
            </a>
            <p className="tlp-mentors-recruit-note">※具体的な座組についてお伝えします。</p>
          </div>

          <p className="tlp-mentors-disclaimer">
            ※ 掲載の写真・氏名・プロフィールはサンプルです。実在の人物ではありません。
          </p>
        </div>
      </div>
    </section>
  );
}
