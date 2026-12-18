#!/usr/bin/env python3
"""挑戦者サポートメンターのポートレートPDF（1名1ページ・全18名）と4名紹介例PDFを生成する。

使い方:
    python3 scripts/generate-mentor-pdfs.py

出力:
    public/mentors/pdf/<id>.pdf

データは src/lib/mentors.ts の MENTORS をそのまま使う（名前・肩書・所属・
専門領域・「私がお役に立てること」3行・顔写真）。実データに差し替えたあと
に再実行すれば、PDFの内容も同じく更新される。

PDF化は Chromium（Playwright の chromium）で行う。
"""
from __future__ import annotations

import base64
import html
import json
import subprocess
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
OUT_DIR = ROOT / "public" / "mentors" / "pdf"
SITE_URL = "https://www.crowdfunding.co.jp/contact?topic=mentor#mentor"


def load_mentors() -> list[dict]:
    script = (
        "import { MENTORS } from './src/lib/mentors';"
        "process.stdout.write(JSON.stringify(MENTORS));"
    )
    raw = subprocess.check_output(
        [str(ROOT / "node_modules" / ".bin" / "tsx"), "-e", script],
        cwd=ROOT,
        text=True,
    )
    return json.loads(raw)


def build_html(mentor: dict) -> str:
    photo_path = (ROOT / "public" / mentor["photo"].lstrip("/")).resolve()
    # page.set_content（about:blank 起点）では file:// の画像が読めないため data URI で埋め込む
    photo_b64 = base64.b64encode(photo_path.read_bytes()).decode("ascii")
    photo_src = f"data:image/jpeg;base64,{photo_b64}"

    def e(value: str) -> str:
        return html.escape(value, quote=True)

    help_items = "\n".join(
        f'<li><span class="num">{i + 1:02d}</span><span class="text">{e(line)}</span></li>'
        for i, line in enumerate(mentor["help"])
    )

    return f"""<!doctype html>
<html lang="ja">
<head>
<meta charset="utf-8" />
<title>{e(mentor['name'])}｜挑戦者サポートメンター</title>
<style>
  @page {{ size: A4; margin: 0; }}
  * {{ box-sizing: border-box; }}
  html, body {{
    margin: 0;
    padding: 0;
    background: #071528;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }}
  body {{
    font-family: "Noto Sans CJK JP", "Noto Sans JP", "Hiragino Sans", "Yu Gothic", sans-serif;
    color: #0b1d3a;
  }}
  .page {{
    width: 210mm;
    height: 297mm;
    padding: 16mm 18mm 14mm;
    display: flex;
    flex-direction: column;
    background: #ffffff;
    overflow: hidden;
  }}
  .topbar {{
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding-bottom: 5mm;
    border-bottom: 1.5px solid #071528;
  }}
  .brand {{
    color: #071528;
    font-size: 12pt;
    font-weight: 900;
    letter-spacing: 0.18em;
  }}
  .brand span {{ color: #c8901a; }}
  .doc-type {{
    color: #6b7789;
    font-size: 8.5pt;
    font-weight: 700;
    letter-spacing: 0.12em;
  }}
  .main {{
    flex: 1 1 auto;
    display: flex;
    align-items: center;
    gap: 8mm;
    margin: 10mm 0 8mm;
    padding: 12mm 6mm 11mm;
    background: linear-gradient(135deg, #f7f9fd 0%, #ffffff 55%, #fbf7ea 100%);
    border: 1px solid #e6ebf3;
    border-radius: 3mm;
  }}
  .photo-wrap {{
    position: relative;
    flex: 0 0 auto;
    width: 68mm;
  }}
  .photo-wrap img {{
    display: block;
    width: 68mm;
    height: 85mm;
    object-fit: cover;
    object-position: center 22%;
    border-radius: 2.5mm;
    border: 1px solid #dbe1ea;
  }}
  .dummy-badge {{
    position: absolute;
    top: 3.5mm;
    left: 3.5mm;
    padding: 1mm 3mm;
    background: rgba(7, 21, 40, 0.9);
    border: 1px solid #e8b33a;
    border-radius: 1mm;
    color: #f4d27a;
    font-size: 8.5pt;
    font-weight: 800;
    letter-spacing: 0.08em;
    line-height: 1.5;
  }}
  .info {{
    flex: 1 1 auto;
    min-width: 0;
  }}
  .chip {{
    display: inline-block;
    padding: 1mm 3.5mm;
    background: #fbf3df;
    border: 1px solid rgba(200, 144, 26, 0.7);
    border-radius: 1mm;
    color: #8a6212;
    font-size: 9.5pt;
    font-weight: 800;
    letter-spacing: 0.04em;
    line-height: 1.5;
  }}
  .affiliation {{
    margin-top: 2mm;
    color: #6b7789;
    font-size: 9pt;
    font-weight: 600;
    line-height: 1.55;
  }}
  .name {{
    margin: 3mm 0 0;
    color: #0b1d3a;
    font-size: 27pt;
    font-weight: 900;
    letter-spacing: 0.06em;
    line-height: 1.3;
  }}
  .area {{
    display: flex;
    align-items: center;
    gap: 2.5mm;
    margin-top: 4mm;
    padding: 2.5mm 3mm;
    background: #f4f7fb;
    border: 1px solid #dfe7f2;
    border-radius: 1.5mm;
    color: #0b1d3a;
    font-size: 10.5pt;
    font-weight: 800;
    line-height: 1.5;
  }}
  .area-label {{
    flex: 0 0 auto;
    padding: 0.3mm 2mm;
    background: #ffffff;
    border: 1px solid #cfdcee;
    border-radius: 1mm;
    color: #44536a;
    font-size: 7.5pt;
    font-weight: 700;
    letter-spacing: 0.05em;
  }}
  .help {{
    margin-top: 7mm;
    padding-top: 5mm;
    border-top: 1.5px solid #e3e8f1;
  }}
  .help-title {{
    margin: 0 0 4mm;
    color: #8a6212;
    font-size: 10.5pt;
    font-weight: 900;
    letter-spacing: 0.08em;
  }}
  .help-title::before {{
    content: '';
    display: inline-block;
    width: 2.5mm;
    height: 2.5mm;
    margin-right: 2.5mm;
    background: #c8901a;
    border-radius: 50%;
    vertical-align: 1.5mm;
  }}
  .help-list {{
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 3.5mm;
  }}
  .help-list li {{
    display: flex;
    align-items: flex-start;
    gap: 3mm;
    color: #1c2a3f;
    font-size: 12pt;
    font-weight: 600;
    line-height: 1.55;
  }}
  .help-list .num {{
    flex: 0 0 auto;
    color: #c8901a;
    font-family: Montserrat, "Helvetica Neue", Arial, sans-serif;
    font-size: 8.5pt;
    font-weight: 800;
    letter-spacing: 0.06em;
    line-height: 1.9;
  }}
  .help-list .text {{ flex: 1 1 auto; }}
  .footer {{
    flex: 0 0 auto;
    padding-top: 5mm;
    border-top: 1px solid #e3e8f1;
  }}
  .note {{
    padding: 3mm 4mm;
    background: #fbf3df;
    border: 1px solid rgba(200, 144, 26, 0.55);
    border-left: 1.2mm solid #c8901a;
    border-radius: 1mm;
    color: #5a420f;
    font-size: 8pt;
    line-height: 1.65;
  }}
  .note strong {{ color: #8a6212; font-weight: 800; }}
  .contact {{
    display: flex;
    align-items: center;
    gap: 4mm;
    margin-top: 3mm;
    padding: 2.6mm 3.5mm;
    background: #f4f7fb;
    border: 1px solid #dfe7f2;
    border-radius: 1.5mm;
  }}
  .contact-title {{
    flex: 0 0 auto;
    color: #0b1d3a;
    font-size: 8.5pt;
    font-weight: 900;
    letter-spacing: 0.05em;
    line-height: 1.4;
  }}
  .contact-body {{
    flex: 1 1 auto;
    min-width: 0;
    color: #1c2a3f;
    font-size: 8pt;
    line-height: 1.55;
  }}
  .contact-body .url {{
    display: block;
    margin: 0.4mm 0;
    color: #0b1d3a;
    font-size: 8.5pt;
    font-weight: 800;
    overflow-wrap: anywhere;
  }}
  .contact-body .mail {{ color: #44536a; }}
  .footer-bottom {{
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6mm;
    margin-top: 4mm;
    color: #8993a3;
    font-size: 7.5pt;
    line-height: 1.5;
  }}
  .footer-bottom .url {{ color: #c8901a; font-weight: 700; }}
</style>
</head>
<body>
  <div class="page">
    <div class="topbar">
      <div class="brand">KAMO <span>FUNDING</span></div>
      <div class="doc-type">挑戦者サポートメンター ポートレート</div>
    </div>

    <div class="main">
      <div class="photo-wrap">
        <span class="dummy-badge">ダミー</span>
        <img src="{photo_src}" alt="" />
      </div>
      <div class="info">
        <span class="chip">{e(mentor['title'])}</span>
        <div class="affiliation">{e(mentor['affiliation'])}</div>
        <h1 class="name">{e(mentor['name'])}</h1>
        <div class="area">
          <span class="area-label">専門領域</span>
          <span>{e(mentor['area'])}</span>
        </div>
        <div class="help">
          <p class="help-title">私がお役に立てること</p>
          <ol class="help-list">
            {help_items}
          </ol>
        </div>
      </div>
    </div>

    <div class="footer">
      <div class="note">
        <strong>現在調整中</strong>：このポートレートはサンプルです。顔写真・氏名・肩書・プロフィールはダミー（仮データ）で、実在の人物ではありません。正式なメンバーが確定次第、順次更新します。
      </div>
      <div class="contact">
        <div class="contact-title">お問い合わせ方法</div>
        <div class="contact-body">
          メンターのご紹介は無料です。下記のページのフォームからお申し込みください（送信後、2営業日以内に担当よりご連絡します）。
          <span class="url">{e(SITE_URL)}</span>
          <span class="mail">メールでも受け付けています：info@local-creation.com</span>
        </div>
      </div>
      <div class="footer-bottom">
        <span>KAMOファンディング 挑戦者サポートメンター</span>
        <span class="url">{e(SITE_URL)}</span>
      </div>
    </div>
  </div>
</body>
</html>
"""



def build_example_html(mentors: list[dict]) -> str:
    """4名分をA4 1枚にまとめた「紹介例」PDFのHTML（2026-12-18 t iku指示）。"""
    def e(value: str) -> str:
        return html.escape(value, quote=True)

    rows_html = []
    for mentor in mentors:
        photo_path = (ROOT / "public" / mentor["photo"].lstrip("/")).resolve()
        photo_b64 = base64.b64encode(photo_path.read_bytes()).decode("ascii")
        help_items = "".join(
            f'<li><span class="num">{i + 1:02d}</span><span class="text">{e(line)}</span></li>'
            for i, line in enumerate(mentor["help"])
        )
        rows_html.append(f"""
    <section class="row">
      <div class="photo-wrap">
        <span class="dummy-badge">ダミー</span>
        <img src="data:image/jpeg;base64,{photo_b64}" alt="" />
      </div>
      <div class="info">
        <div class="head">
          <h2 class="name">{e(mentor['name'])}</h2>
          <span class="chip">{e(mentor['title'])}</span>
          <span class="area"><span class="area-label">専門領域</span>{e(mentor['area'])}</span>
        </div>
        <div class="affiliation">{e(mentor['affiliation'])}</div>
        <div class="help-title">私がお役に立てること</div>
        <ol class="help-list">{help_items}</ol>
      </div>
    </section>""")

    return f"""<!doctype html>
<html lang="ja">
<head>
<meta charset="utf-8" />
<title>挑戦者サポートメンター ご紹介例（{len(mentors)}名）</title>
<style>
  @page {{ size: A4; margin: 0; }}
  * {{ box-sizing: border-box; }}
  html, body {{ margin: 0; padding: 0; background: #071528; -webkit-print-color-adjust: exact; print-color-adjust: exact; }}
  body {{ font-family: "Noto Sans CJK JP", "Noto Sans JP", "Hiragino Sans", "Yu Gothic", sans-serif; color: #0b1d3a; }}
  .page {{
    width: 210mm; height: 297mm; padding: 11mm 14mm 9mm;
    display: flex; flex-direction: column; background: #ffffff; overflow: hidden;
  }}
  .topbar {{ display: flex; align-items: center; justify-content: space-between; padding-bottom: 4mm; border-bottom: 1.5px solid #071528; }}
  .brand {{ color: #071528; font-size: 11.5pt; font-weight: 900; letter-spacing: 0.18em; }}
  .brand span {{ color: #c8901a; }}
  .doc-type {{ color: #6b7789; font-size: 8.5pt; font-weight: 700; letter-spacing: 0.1em; }}
  .rows {{ flex: 1 1 auto; display: flex; flex-direction: column; }}
  .row {{
    display: flex; gap: 8mm; padding: 5.5mm 0;
    border-bottom: 1px solid #e3e8f1;
  }}
  .row:last-child {{ border-bottom: none; }}
  .photo-wrap {{ position: relative; flex: 0 0 auto; width: 34mm; }}
  .photo-wrap img {{
    display: block; width: 34mm; height: 42.5mm; object-fit: cover; object-position: center 22%;
    border-radius: 2mm; border: 1px solid #dbe1ea;
  }}
  .dummy-badge {{
    position: absolute; top: 1.8mm; left: 1.8mm; padding: 0.5mm 2mm;
    background: rgba(7, 21, 40, 0.9); border: 1px solid #e8b33a; border-radius: 0.8mm;
    color: #f4d27a; font-size: 7.5pt; font-weight: 800; letter-spacing: 0.06em; line-height: 1.5;
  }}
  .info {{ flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; }}
  .head {{ display: flex; align-items: center; flex-wrap: wrap; gap: 2.5mm; }}
  .name {{ margin: 0; color: #0b1d3a; font-size: 16.5pt; font-weight: 900; letter-spacing: 0.05em; line-height: 1.25; }}
  .chip {{
    padding: 0.5mm 2.5mm; background: #fbf3df; border: 1px solid rgba(200, 144, 26, 0.7);
    border-radius: 0.8mm; color: #8a6212; font-size: 8pt; font-weight: 800; line-height: 1.5;
  }}
  .area {{
    display: inline-flex; align-items: center; gap: 1.8mm; padding: 0.6mm 2.2mm;
    background: #f4f7fb; border: 1px solid #dfe7f2; border-radius: 1mm;
    color: #0b1d3a; font-size: 8.5pt; font-weight: 800; line-height: 1.5;
  }}
  .area-label {{
    padding: 0 1.5mm; background: #ffffff; border: 1px solid #cfdcee; border-radius: 0.7mm;
    color: #44536a; font-size: 6.8pt; font-weight: 700; letter-spacing: 0.04em;
  }}
  .affiliation {{ margin-top: 1mm; color: #6b7789; font-size: 8.5pt; font-weight: 600; line-height: 1.45; }}
  .help-title {{
    margin: 2.6mm 0 1.4mm; color: #8a6212; font-size: 8.5pt; font-weight: 900; letter-spacing: 0.06em;
  }}
  .help-title::before {{
    content: ''; display: inline-block; width: 2mm; height: 2mm; margin-right: 2mm;
    background: #c8901a; border-radius: 50%; vertical-align: 0.5mm;
  }}
  .help-list {{ list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 1.5mm; }}
  .help-list li {{ display: flex; gap: 2.5mm; color: #1c2a3f; font-size: 10pt; font-weight: 600; line-height: 1.5; }}
  .help-list .num {{ flex: 0 0 auto; color: #c8901a; font-size: 8pt; font-weight: 800; letter-spacing: 0.05em; line-height: 1.75; }}
  .help-list .text {{ flex: 1 1 auto; }}
  .footer {{ flex: 0 0 auto; padding-top: 3.5mm; border-top: 1px solid #e3e8f1; }}
  .contact {{
    display: flex; align-items: center; gap: 4mm; padding: 2.6mm 3.5mm;
    background: #f4f7fb; border: 1px solid #dfe7f2; border-radius: 1.5mm;
  }}
  .contact-title {{ flex: 0 0 auto; color: #0b1d3a; font-size: 8.5pt; font-weight: 900; letter-spacing: 0.05em; }}
  .contact-body {{ flex: 1 1 auto; min-width: 0; color: #1c2a3f; font-size: 8pt; line-height: 1.55; }}
  .contact-body .url {{ display: block; margin: 0.3mm 0; color: #0b1d3a; font-size: 8.5pt; font-weight: 800; overflow-wrap: anywhere; }}
  .contact-body .mail {{ color: #44536a; }}
  .note {{
    margin-top: 3mm; padding: 2.2mm 3.2mm; background: #fbf3df; border: 1px solid rgba(200, 144, 26, 0.55);
    border-left: 1.1mm solid #c8901a; border-radius: 1mm; color: #5a420f; font-size: 7.5pt; line-height: 1.6;
  }}
  .note strong {{ color: #8a6212; font-weight: 800; }}
  .footer-bottom {{
    display: flex; align-items: center; justify-content: space-between; gap: 6mm;
    margin-top: 2.5mm; color: #8993a3; font-size: 7pt; line-height: 1.5;
  }}
</style>
</head>
<body>
  <div class="page">
    <div class="topbar">
      <div class="brand">KAMO <span>FUNDING</span></div>
      <div class="doc-type">挑戦者サポートメンター ご紹介例（{len(mentors)}名）</div>
    </div>

    <div class="rows">{''.join(rows_html)}
    </div>

    <div class="footer">
      <div class="contact">
        <div class="contact-title">お問い合わせ方法</div>
        <div class="contact-body">
          メンターのご紹介は無料です。下記のページのフォームからお申し込みください（送信後、2営業日以内に担当よりご連絡します）。
          <span class="url">{e(SITE_URL)}</span>
          <span class="mail">メールでも受け付けています：info@local-creation.com</span>
        </div>
      </div>
      <div class="note">
        <strong>現在調整中</strong>：このポートレートはサンプルです。顔写真・氏名・肩書・プロフィールはダミー（仮データ）で、実在の人物ではありません。正式なメンバーが確定次第、順次更新します。
      </div>
      <div class="footer-bottom">
        <span>KAMOファンディング 挑戦者サポートメンター</span>
        <span>{e(SITE_URL)}</span>
      </div>
    </div>
  </div>
</body>
</html>
"""



def main() -> None:
    mentors = load_mentors()
    OUT_DIR.mkdir(parents=True, exist_ok=True)

    with sync_playwright() as p:
        browser = p.chromium.launch()
        page = browser.new_page()
        for mentor in mentors:
            out_path = ROOT / "public" / mentor["pdf"].lstrip("/")
            out_path.parent.mkdir(parents=True, exist_ok=True)
            page.set_content(build_html(mentor), wait_until="load")
            page.pdf(
                path=str(out_path),
                format="A4",
                print_background=True,
                prefer_css_page_size=True,
                margin={"top": "0", "right": "0", "bottom": "0", "left": "0"},
            )
            print(f"generated {out_path.relative_to(ROOT)}")

        # 2026-12-18 t iku指示: 4名分をA4 1枚にまとめた「紹介例」PDF（先頭の4名）
        example_out = OUT_DIR / "example-4.pdf"
        page.set_content(build_example_html(mentors[:4]), wait_until="load")
        page.pdf(
            path=str(example_out),
            format="A4",
            print_background=True,
            prefer_css_page_size=True,
            margin={"top": "0", "right": "0", "bottom": "0", "left": "0"},
        )
        print(f"generated {example_out.relative_to(ROOT)} (4 mentors, 1 page)")
        browser.close()

    print(f"done: {len(mentors)} PDFs in {OUT_DIR.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
