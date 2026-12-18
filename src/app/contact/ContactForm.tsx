'use client';

import { useMemo, useState } from 'react';
import '@/styles/supporter-register.css';
import '@/styles/listing-apply.css';
import '@/styles/contact.css';
import '@/styles/mentors.css';
import SiteHeader from '@/components/SiteHeader';
import LegalFooter from '@/components/LegalFooter';
import {
  CONTACT_KINDS,
  CONTACT_MENTOR_KIND,
  CONTACT_MESSAGE_MAX,
  CONTACT_PRESS_KIND,
  validateContact,
} from '@/lib/contact-shared';
import {
  MENTORS,
  DISPLAY_MENTORS,
  MENTOR_AREAS,
  type Mentor,
  type MentorArea,
} from '@/lib/mentors';

/**
 * 質問・問い合わせ・取材依頼のフォーム。
 *
 * 🔴 検証は共有モジュール（validateContact）を使う。
 *    サーバー（/api/contact）も同じ関数で検証している。
 * 🔴 取材依頼を選んだときだけ、書いてほしい項目を補足で出す
 *    （必須にはしない。取材の依頼は相手の都合で項目が変わるため）。
 *
 * 2026-12-03 t iku承認モックアップ: /contact?topic=mentor で来たときだけ、
 * 「どなたを紹介してほしいですか？」の選択UIを出す（分野で絞り込んで複数選択）。
 * 選んだメンター名は API → メール本文（控え・社内アラートの両方）と添付PDFに載る。
 * topic の無い通常のお問い合わせでは、このUIは出さない（既存の見た目を変えない）。
 * 2026-12-18 t iku指示: 各メンターの「名前・肩書・専門領域・私がお役に立てること（3行）」を
 * PDFポートレートと同じ内容で表示する。
 */
interface ContactFormProps {
  /** /contact?topic=mentor のとき true */
  mentorTopic?: boolean;
}

export default function ContactForm({ mentorTopic = false }: ContactFormProps) {
  const [kind, setKind] = useState<string>(mentorTopic ? CONTACT_MENTOR_KIND : '');
  // 2026-12-07 t iku指示: 該当する方（クラウドファンディングアドバイザー／挑戦者サポートメンター立候補）のチェック（任意）
  const [wantsAdvisor, setWantsAdvisor] = useState(false);
  const [wantsMentor, setWantsMentor] = useState(false);
  const [messageLength, setMessageLength] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [confirmationSent, setConfirmationSent] = useState(true);
  const [errors, setErrors] = useState<string[]>([]);

  // ===== メンター選択（topic=mentor のときだけ使う） =====
  const [selectedMentors, setSelectedMentors] = useState<string[]>([]);
  const [mentorNone, setMentorNone] = useState(false);
  const [mentorArea, setMentorArea] = useState<MentorArea | 'all'>('all');
  const selectedMentorList = useMemo<Mentor[]>(() => {
    return MENTORS.filter((m) => selectedMentors.includes(m.name));
  }, [selectedMentors]);
  const visibleMentors = useMemo<Mentor[]>(() => {
    return mentorArea === 'all' ? DISPLAY_MENTORS : DISPLAY_MENTORS.filter((m) => m.area === mentorArea);
  }, [mentorArea]);

  const toggleMentor = (name: string) => {
    setMentorNone(false);
    setSelectedMentors((prev) =>
      prev.includes(name) ? prev.filter((n) => n !== name) : [...prev, name]
    );
  };
  const removeMentor = (name: string) => {
    setSelectedMentors((prev) => prev.filter((n) => n !== name));
  };
  const chooseNoMentor = () => {
    // もう一度押すと解除（メンターを選び直せる）
    setMentorNone((prev) => {
      if (prev) return false;
      setSelectedMentors([]);
      return true;
    });
  };
  /** 選択UIの「この内容で申し込みへ進む」＝入力欄までスクロール（送信は下部のボタン） */
  const scrollToFields = () => {
    document.getElementById('contact-fields')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (submitting) return;

    const fd = new FormData(e.currentTarget);
    const get = (k: string) => String(fd.get(k) ?? '').trim();
    const payload = {
      // メンター紹介では種類のラジオを出さないため、state の値を使う
      kind: kind || get('kind'),
      name: get('name'),
      organization: get('organization'),
      email: get('email'),
      phone: get('phone'),
      message: get('message'),
      agree: fd.get('agree') === 'on',
      // 2026-12-07 t iku指示: 該当する方のチェック
      wantsAdvisor,
      wantsMentor,
      // topic=mentor のときだけ送る。選んでいなければ「選ばずに相談する」と同じ扱い
      ...(mentorTopic
        ? {
            mentors: selectedMentors,
            mentorMode: (mentorNone || selectedMentors.length === 0 ? 'none' : 'selected') as
              | 'selected'
              | 'none',
          }
        : {}),
    };

    const checked = validateContact(payload);
    if (!checked.ok) {
      setErrors(checked.errors);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    setSubmitting(true);
    setErrors([]);
    try {
      const res = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        errors?: string[];
        confirmationSent?: boolean;
      };
      if (!res.ok || !data.ok) {
        setErrors(
          data.errors && data.errors.length > 0
            ? data.errors
            : ['送信に失敗しました。時間をおいてもう一度お試しください']
        );
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }
      setConfirmationSent(data.confirmationSent !== false);
      setSubmitted(true);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch {
      setErrors(['通信エラーで送信できませんでした。電波の良い場所でもう一度お試しください']);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="contact-page">
      <SiteHeader current="/contact" />

      <section className="hero">
        <div className="container">
          {mentorTopic ? (
            <>
              <div className="hero-badge">メンターの紹介依頼（現在調整中）</div>
              <h1>
                どなたを<span className="gold">紹介してほしい</span>ですか？
              </h1>
              <p>
                ご希望のメンターを選んで、そのままお申し込みください。
                <br />
                まだ決まっていない場合は、選ばずに送信していただいても大丈夫です。
              </p>
              <p className="mentor-status-notice" role="note">
                <strong>現在調整中</strong>：下記のメンターは、顔写真・氏名・プロフィールがダミー（サンプル）です。実在の人物ではありません。正式なメンバーが確定次第、順次更新します。
              </p>
            </>
          ) : (
            <>
              <div className="hero-badge">お問い合わせ</div>
              <h1>
                質問・問い合わせ・<span className="gold">取材依頼</span>
              </h1>
              <p>
                ご質問、掲載・支援のご相談、取材・メディア掲載のご依頼は、
                <br />
                こちらのフォームからお送りください。
              </p>
            </>
          )}
        </div>
      </section>

      <section className={`form-section${mentorTopic ? ' is-mentor' : ''}`} id="contact">
        <div className="container">
          <div className={`form-card${mentorTopic ? ' is-mentor' : ''}`}>
            {submitted ? (
              <div className="success-state">
                <div className="check"></div>
                <h3>お問い合わせを受け付けました</h3>
                <p>
                  内容を確認のうえ、原則として2営業日以内にご返信します。
                  {confirmationSent ? (
                    <>
                      <br />
                      同じ内容を、ご入力のメールアドレスにもお送りしました。
                    </>
                  ) : (
                    <>
                      <br />
                      控えメールをお送りできなかったため、受付の控えは残っていません。
                      お急ぎの場合は info@local-creation.com へ直接ご連絡ください。
                    </>
                  )}
                </p>
                <p className="contact-back">
                  <a href="/">トップページへ戻る</a>
                </p>
              </div>
            ) : (
              <>
                <h2>
                  {mentorTopic ? (
                    <>
                      メンター紹介の<span className="gold">お申し込み</span>
                    </>
                  ) : (
                    <>
                      お問い合わせ<span className="gold">フォーム</span>
                    </>
                  )}
                </h2>
                <p className="form-sub">
                  {mentorTopic ? (
                    <>
                      メンターの紹介は無料です。送信後、2営業日以内に担当よりご連絡します。
                      <br />
                      お急ぎの場合は info@local-creation.com へ直接ご連絡ください。
                    </>
                  ) : (
                    <>
                      返信は原則として2営業日以内（土日祝を除く）です。
                      <br />
                      お急ぎの場合は info@local-creation.com へ直接ご連絡ください。
                    </>
                  )}
                </p>

                {errors.length > 0 && (
                  <div className="apply-error" role="alert">
                    {errors.map((msg) => (
                      <p key={msg}>{msg}</p>
                    ))}
                  </div>
                )}

                {mentorTopic && (
                  <div className="contact-mentors" id="mentor">
                    <ol className="contact-mentors-steps" aria-label="お申し込みの流れ">
                      <li className="contact-mentors-step">
                        <span className="contact-mentors-step-no">1</span>
                        基本情報の入力
                      </li>
                      <li className="contact-mentors-step is-current" aria-current="step">
                        <span className="contact-mentors-step-no">2</span>
                        メンターの選択
                      </li>
                      <li className="contact-mentors-step">
                        <span className="contact-mentors-step-no">3</span>
                        送信
                      </li>
                    </ol>

                    <p className="contact-mentors-eyebrow">CHOOSE MENTORS</p>
                    <h3 className="contact-mentors-heading">どなたを紹介してほしいですか？</h3>
                    <p className="contact-mentors-lead">
                      ご希望のメンターをいくつでも選べます。分野で絞り込めます。まだ決まっていない場合は、そのまま送信していただければ担当がご提案します。
                    </p>
                    <p className="contact-mentors-notice" role="note">
                      <strong>現在調整中</strong>：表示しているメンターはダミー（サンプル）です。実在の人物ではありません。
                    </p>

                    <div className="contact-mentors-layout">
                      <div className="contact-mentors-main">
                        <div className="contact-mentors-filters" role="group" aria-label="分野で絞り込む">
                          <button
                            type="button"
                            className={`contact-mentors-filter${mentorArea === 'all' ? ' is-on' : ''}`}
                            aria-pressed={mentorArea === 'all'}
                            onClick={() => setMentorArea('all')}
                          >
                            すべて <span>{DISPLAY_MENTORS.length}</span>
                          </button>
                          {MENTOR_AREAS.map((area) => (
                            <button
                              type="button"
                              key={area}
                              className={`contact-mentors-filter${mentorArea === area ? ' is-on' : ''}`}
                              aria-pressed={mentorArea === area}
                              onClick={() => setMentorArea(area)}
                            >
                              {area}{' '}
                              <span>{DISPLAY_MENTORS.filter((m) => m.area === area).length}</span>
                            </button>
                          ))}
                        </div>

                        <ul className="contact-mentors-list">
                          {visibleMentors.map((mentor) => {
                            const checked = selectedMentors.includes(mentor.name);
                            return (
                              <li key={mentor.id}>
                                <label
                                  className={`contact-mentor-option${checked ? ' is-checked' : ''}${
                                    mentorNone ? ' is-muted' : ''
                                  }`}
                                >
                                  <input
                                    type="checkbox"
                                    name="mentors"
                                    value={mentor.name}
                                    checked={checked}
                                    onChange={() => toggleMentor(mentor.name)}
                                  />
                                  <span className="contact-mentor-check" aria-hidden="true" />
                                  <span className="contact-mentor-photo">
                                    <img src={mentor.photo} alt="" width={42} height={52} loading="lazy" />
                                  </span>
                                  <span className="contact-mentor-text">
                                    <span className="contact-mentor-name-row">
                                      <strong>{mentor.name}</strong>
                                      <span className="contact-mentor-chip">{mentor.title}</span>
                                      <span className="contact-mentor-dummy">ダミー</span>
                                    </span>
                                    <span className="contact-mentor-affiliation">
                                      {mentor.affiliation}
                                    </span>
                                    <span className="contact-mentor-area">
                                      <span className="contact-mentor-area-label">専門領域</span>
                                      {mentor.area}
                                    </span>
                                    <span className="contact-mentor-help">
                                      <span className="contact-mentor-help-title">
                                        私がお役に立てること
                                      </span>
                                      <span className="contact-mentor-help-list">
                                        {mentor.help.map((line) => (
                                          <span key={line}>{line}</span>
                                        ))}
                                      </span>
                                    </span>
                                  </span>
                                </label>
                              </li>
                            );
                          })}
                        </ul>
                      </div>

                      <aside className="contact-mentors-side">
                        <div className="contact-mentors-panel">
                          <div className="contact-mentors-panel-head">
                            <span>選択中のメンター</span>
                            <span className="contact-mentors-count">{selectedMentorList.length}名</span>
                          </div>
                          {selectedMentorList.length > 0 ? (
                            <ul className="contact-mentors-selected">
                              {selectedMentorList.map((mentor) => (
                                <li key={mentor.id}>
                                  <span className="contact-mentors-selected-photo">
                                    <img src={mentor.photo} alt="" width={44} height={44} />
                                  </span>
                                  <span className="contact-mentors-selected-body">
                                    <strong>{mentor.name}</strong>
                                    <span>{mentor.affiliation}</span>
                                  </span>
                                  <button
                                    type="button"
                                    className="contact-mentors-remove"
                                    aria-label={`${mentor.name}を外す`}
                                    onClick={() => removeMentor(mentor.name)}
                                  >
                                    ×
                                  </button>
                                </li>
                              ))}
                            </ul>
                          ) : (
                            <p className="contact-mentors-empty">
                              {mentorNone
                                ? 'メンターを選ばずに相談します。担当がご提案します。'
                                : 'まだ選ばれていません。選ぶとここにまとまります。'}
                            </p>
                          )}

                          <button
                            type="button"
                            className="contact-mentors-next"
                            onClick={scrollToFields}
                          >
                            この内容で申し込みへ進む
                            <span aria-hidden="true">→</span>
                          </button>
                          <p className="contact-mentors-panel-note">
                            無料・オンライン45分。送信後、2営業日以内に担当よりご連絡します。
                          </p>
                          <button
                            type="button"
                            className={`contact-mentors-none${mentorNone ? ' is-on' : ''}`}
                            aria-pressed={mentorNone}
                            onClick={chooseNoMentor}
                          >
                            メンターを選ばずに相談する
                          </button>
                        </div>

                        <div className="contact-mentors-flow">
                          <h4>選んだあとの流れ</h4>
                          <ol>
                            <li>
                              <span>01</span>この内容で送信
                            </li>
                            <li>
                              <span>02</span>事務局が内容を確認（2営業日以内）
                            </li>
                            <li>
                              <span>03</span>メンターをご紹介・日程調整
                            </li>
                          </ol>
                          <p>メンターの紹介は無料です。</p>
                        </div>
                      </aside>
                    </div>
                  </div>
                )}

                <div id="contact-fields" />
                <form onSubmit={handleSubmit} noValidate className="contact-fields-form">
                  {!mentorTopic && (
                  <div className="form-group">
                    <label>
                      お問い合わせの種類 <span className="required">必須</span>
                    </label>
                    <div className="apply-radios is-contact-kinds">
                      {CONTACT_KINDS.map((v) => (
                        <label key={v} className={`apply-radio${kind === v ? ' is-checked' : ''}`}>
                          <input
                            type="radio"
                            name="kind"
                            value={v}
                            required
                            checked={kind === v}
                            onChange={() => setKind(v)}
                          />
                          {v}
                        </label>
                      ))}
                    </div>
                    {kind === CONTACT_PRESS_KIND && (
                      <p className="contact-kind-note">
                        媒体名・企画の概要・掲載予定日・取材をご希望の内容を「お問い合わせ内容」にご記入ください。
                        会社名・媒体名の欄もあわせてご利用ください。
                      </p>
                    )}
                  </div>
                  )}

                  {/* 2026-12-07 t iku指示: 該当する方チェック。2026-12-18 t iku指示で表記と注記を変更 */}
                  <div className="form-group">
                    <label>該当する方（任意）</label>
                    <div className="contact-checks">
                      <label>
                        <input
                          type="checkbox"
                          name="wantsAdvisor"
                          checked={wantsAdvisor}
                          onChange={(e) => setWantsAdvisor(e.target.checked)}
                        />
                        クラウドファンディングアドバイザー
                      </label>
                      <label>
                        <input
                          type="checkbox"
                          name="wantsMentor"
                          checked={wantsMentor}
                          onChange={(e) => setWantsMentor(e.target.checked)}
                        />
                        挑戦者サポートメンターに立候補する
                      </label>
                    </div>
                    <p className="contact-checks-note">
                      ※（内容に専門分野・実績・経験年数を記載ください）
                    </p>
                  </div>

                  <div className="form-group">
                    <label htmlFor="contact-name">
                      お名前 <span className="required">必須</span>
                    </label>
                    <input
                      id="contact-name"
                      type="text"
                      name="name"
                      required
                      maxLength={100}
                      autoComplete="name"
                      placeholder="山田 太郎"
                    />
                  </div>

                  <div className="form-group">
                    <label htmlFor="contact-organization">会社名・媒体名（任意）</label>
                    <input
                      id="contact-organization"
                      type="text"
                      name="organization"
                      maxLength={120}
                      autoComplete="organization"
                      placeholder="株式会社〇〇／〇〇編集部"
                    />
                  </div>

                  <div className="form-row">
                    <div className="form-group">
                      <label htmlFor="contact-email">
                        メールアドレス <span className="required">必須</span>
                      </label>
                      <input
                        id="contact-email"
                        type="email"
                        name="email"
                        required
                        maxLength={254}
                        autoComplete="email"
                        placeholder="example@email.com"
                      />
                    </div>
                    <div className="form-group">
                      <label htmlFor="contact-phone">電話番号（任意）</label>
                      <input
                        id="contact-phone"
                        type="tel"
                        name="phone"
                        maxLength={30}
                        autoComplete="tel"
                        placeholder="090-1234-5678"
                      />
                    </div>
                  </div>

                  <div className="form-group">
                    <label htmlFor="contact-message">
                      お問い合わせ内容 <span className="required">必須</span>
                    </label>
                    <textarea
                      id="contact-message"
                      name="message"
                      required
                      maxLength={CONTACT_MESSAGE_MAX}
                      rows={8}
                      placeholder="ご質問・ご相談の内容をご記入ください。"
                      onChange={(e) => setMessageLength(e.target.value.length)}
                    ></textarea>
                    <p className="apply-count-line">
                      {messageLength}/{CONTACT_MESSAGE_MAX}文字
                    </p>
                  </div>

                  <label className="apply-agree">
                    <input type="checkbox" name="agree" required />
                    <span>
                      <a href="/privacy" target="_blank" rel="noopener noreferrer">
                        プライバシーポリシー
                      </a>
                      に同意します
                    </span>
                  </label>

                  <button type="submit" className="form-submit" disabled={submitting}>
                    {submitting ? '送信中…' : 'この内容で送信する'}
                  </button>
                  <p className="form-note">
                    送信後、受付の控えをメールでお送りします。
                  </p>
                </form>
              </>
            )}
          </div>
        </div>
      </section>

      <footer className="footer">
        &copy; 2026 KAMO FUNDING. 共犯者を集め、夢を叶える場所。
        <LegalFooter />
      </footer>
    </div>
  );
}
