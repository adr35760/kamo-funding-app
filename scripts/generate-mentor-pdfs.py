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
    """1名分のポートレートPDF（A4 1ページ）。
    2026-12-18 t iku「左に寄りすぎ・バランスとかっこよさ」→ 紺のヘッダー帯＋中央寄せの2カラム＋
    お役に立てることパネルに再設計。"""
    photo_path = (ROOT / "public" / mentor["photo"].lstrip("/")).resolve()
    photo_b64 = base64.b64encode(photo_path.read_bytes()).decode("ascii")
    photo_src = f"data:image/jpeg;base64,{photo_b64}"

    def e(value: str) -> str:
        return html.escape(value, quote=True)

    help_items = "".join(
        f'<li><span class="num">{i + 1:02d}</span><span class="text">{e(line)}</span></li>'
        for i, line in enumerate(mentor["help"])
    )
    is_sample = bool(mentor.get("sample"))
    dummy_badge = '<span class="dummy-badge">ダミー</span>' if is_sample else ''
    sample_note = (
        '<div class="note"><strong>現在調整中</strong>：このポートレートはサンプルです。'
        '顔写真・氏名・肩書・プロフィールはダミー（仮データ）で、実在の人物ではありません。'
        '正式なメンバーが確定次第、順次更新します。</div>'
        if is_sample else ''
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
    margin: 0; padding: 0; background: #ffffff;
    -webkit-print-color-adjust: exact; print-color-adjust: exact;
  }}
  body {{ font-family: "Noto Sans CJK JP", "Noto Sans JP", "Hiragino Sans", "Yu Gothic", sans-serif; color: #0b1d3a; }}
  .page {{ width: 210mm; height: 297mm; display: flex; flex-direction: column; background: #ffffff; overflow: hidden; }}
  .header {{
    flex: 0 0 auto; height: 24mm; padding: 0 16mm;
    background: #071528;
    display: flex; align-items: center; justify-content: space-between;
  }}
  .brand {{ color: #ffffff; font-size: 12pt; font-weight: 900; letter-spacing: 0.18em; }}
  .brand span {{ color: #e8b33a; }}
  .doc-type {{ color: rgba(255, 255, 255, 0.75); font-size: 8.5pt; font-weight: 700; letter-spacing: 0.12em; }}
  .main {{ flex: 1 1 auto; display: flex; flex-direction: column; justify-content: center; padding: 12mm 16mm 6mm; }}
  .top-row {{ display: flex; gap: 12mm; align-items: flex-start; }}
  .photo-wrap {{ position: relative; flex: 0 0 auto; width: 96mm; }}
  .photo-wrap img {{
    display: block; width: 96mm; height: 120mm; object-fit: cover; object-position: center 22%;
    border-radius: 2.5mm; border: 1px solid #dbe1ea;
  }}
  .dummy-badge {{
    position: absolute; top: 3mm; left: 3mm; padding: 0.5mm 2.6mm;
    background: rgba(7, 21, 40, 0.9); border: 1px solid #e8b33a; border-radius: 0.8mm;
    color: #f4d27a; font-size: 8pt; font-weight: 800; letter-spacing: 0.08em; line-height: 1.5;
  }}
  .info {{ flex: 1 1 auto; min-width: 0; padding-top: 1mm; }}
  .eyebrow {{ margin: 0; color: #c8901a; font-size: 7.5pt; font-weight: 800; letter-spacing: 0.3em; }}
  .chip {{
    display: inline-block; margin-top: 4mm; padding: 0.7mm 3mm;
    background: #fbf3df; border: 1px solid rgba(200, 144, 26, 0.7); border-radius: 1mm;
    color: #8a6212; font-size: 9pt; font-weight: 800; letter-spacing: 0.04em; line-height: 1.5;
  }}
  .name {{ margin: 2.5mm 0 0; color: #0b1d3a; font-size: 29pt; font-weight: 900; letter-spacing: 0.06em; line-height: 1.25; }}
  .rule {{ width: 30mm; height: 2px; margin: 4mm 0; background: #c8901a; }}
  .aff {{ color: #5a6b80; font-size: 9pt; font-weight: 600; line-height: 1.55; }}
  .aff .lbl {{ color: #8a6212; font-weight: 800; margin-right: 1.4mm; }}
  .area {{
    display: flex; align-items: center; gap: 2mm; margin-top: 3mm; padding: 1.7mm 2.2mm;
    background: #f4f7fb; border: 1px solid #dfe7f2; border-radius: 1.2mm;
    color: #0b1d3a; font-size: 10pt; font-weight: 800; line-height: 1.5;
  }}
  .area-label {{
    flex: 0 0 auto; padding: 0.1mm 1.8mm; background: #ffffff;
    border: 1px solid #cfdcee; border-radius: 0.8mm;
    color: #44536a; font-size: 7pt; font-weight: 700; letter-spacing: 0.05em;
  }}
  .help {{
    margin-top: 8mm; padding: 5mm 7mm 6mm;
    background: linear-gradient(135deg, #f7f9fd 0%, #ffffff 60%, #fbf7ea 100%);
    border: 1px solid #e3e9f2; border-radius: 2mm;
  }}
  .help-title {{
    margin: 0 0 4mm; display: flex; align-items: center; gap: 2.5mm;
    color: #8a6212; font-size: 10pt; font-weight: 900; letter-spacing: 0.08em;
  }}
  .help-title::before {{ content: ''; width: 2.5mm; height: 2.5mm; background: #c8901a; border-radius: 50%; }}
  .help-list {{ list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 3mm; }}
  .help-list li {{ display: flex; gap: 3mm; color: #1c2a3f; font-size: 12.5pt; font-weight: 600; line-height: 1.5; }}
  .help-list .num {{
    flex: 0 0 auto; color: #c8901a; font-family: Montserrat, "Helvetica Neue", Arial, sans-serif;
    font-size: 9pt; font-weight: 800; letter-spacing: 0.06em; line-height: 2;
  }}
  .help-list .text {{ flex: 1 1 auto; }}
  .footer {{ flex: 0 0 auto; padding: 0 16mm 9mm; }}
  .contact {{
    display: flex; align-items: center; gap: 4mm; padding: 2.4mm 3.4mm;
    background: #f4f7fb; border: 1px solid #dfe7f2; border-radius: 1.5mm;
  }}
  .contact-title {{ flex: 0 0 auto; color: #0b1d3a; font-size: 8.5pt; font-weight: 900; letter-spacing: 0.05em; }}
  .contact-body {{ flex: 1 1 auto; min-width: 0; color: #1c2a3f; font-size: 8pt; line-height: 1.55; }}
  .contact-body .url {{ display: block; margin: 0.3mm 0; color: #0b1d3a; font-size: 8.5pt; font-weight: 800; overflow-wrap: anywhere; }}
  .contact-body .mail {{ color: #44536a; }}
  .note {{
    margin-top: 2.6mm; padding: 2.2mm 3.2mm;
    background: #fbf3df; border: 1px solid rgba(200, 144, 26, 0.55); border-left: 1.1mm solid #c8901a; border-radius: 1mm;
    color: #5a420f; font-size: 7.5pt; line-height: 1.6;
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
    <div class="header">
      <div class="brand">KAMO <span>FUNDING</span></div>
      <div class="doc-type">挑戦者サポートメンター ポートレート</div>
    </div>

    <div class="main">
      <div class="top-row">
        <div class="photo-wrap">
          {dummy_badge}
          <img src="{photo_src}" alt="" />
        </div>
        <div class="info">
          <p class="eyebrow">MENTOR PROFILE</p>
          <span class="chip">{e(mentor['title'])}</span>
          <h1 class="name">{e(mentor['name'])}</h1>
          <div class="rule"></div>
          <div class="aff"><span class="lbl">肩書</span>{e(mentor['affiliation'])}</div>
          <div class="area">
            <span class="area-label">専門分野</span>
            <span>{e(mentor['area'])}</span>
          </div>
        </div>
      </div>
      <div class="help">
        <p class="help-title">お役に立てること</p>
        <ol class="help-list">{help_items}</ol>
      </div>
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
      {sample_note}
      <div class="footer-bottom">
        <span>KAMOファンディング 挑戦者サポートメンター</span>
        <span>{e(SITE_URL)}</span>
      </div>
    </div>
  </div>
</body>
</html>
"""


ROW_BLOCK_HEIGHT_MM = 38
ROWS_AREA_HEIGHT_MM = 228  # 6名 × 38mm
ROWS_AREA_TOP_MM = 18        # テンプレートのヘッダー帯の高さ


def build_row_block_html(mentor: dict) -> str:
    """選択メンバー1名分の「行」PDF（210mm × 38mm）。
    2026-12-18 t iku「左に寄りすぎ・バランス」→ 3カラム（写真｜情報｜専門分野）に再設計し、
    右端まで使って左右のバランスを取る。実行時に pdf-lib で A4 1枚に縦に並べる。
    """
    photo_path = (ROOT / "public" / mentor["photo"].lstrip("/")).resolve()
    photo_b64 = base64.b64encode(photo_path.read_bytes()).decode("ascii")

    def e(value: str) -> str:
        return html.escape(value, quote=True)

    help_items = "".join(
        f'<li><span class="num">{i + 1:02d}</span><span class="text">{e(line)}</span></li>'
        for i, line in enumerate(mentor["help"])
    )

    dummy_badge = '<span class="dummy">ダミー</span>' if mentor.get("sample") else ""

    return f"""<!doctype html>
<html lang="ja">
<head>
<meta charset="utf-8" />
<style>
  @page {{ size: 210mm {ROW_BLOCK_HEIGHT_MM}mm; margin: 0; }}
  * {{ box-sizing: border-box; }}
  html, body {{ margin: 0; padding: 0; background: #ffffff; -webkit-print-color-adjust: exact; print-color-adjust: exact; }}
  body {{ font-family: "Noto Sans CJK JP", "Noto Sans JP", "Hiragino Sans", "Yu Gothic", sans-serif; color: #0b1d3a; }}
  .row {{
    width: 210mm; height: {ROW_BLOCK_HEIGHT_MM}mm;
    display: flex; align-items: center; gap: 6mm;
    padding: 2.5mm 16mm;
    border-bottom: 1px solid #e3e8f1;
  }}
  .photo {{ position: relative; flex: 0 0 auto; width: 24mm; }}
  .photo img {{ display: block; width: 24mm; height: 30mm; object-fit: cover; object-position: center 22%; border-radius: 1.5mm; border: 1px solid #dbe1ea; }}
  .dummy {{ position: absolute; top: 1.4mm; left: 1.4mm; padding: 0.2mm 1.4mm; background: rgba(7, 21, 40, 0.9); border: 1px solid #e8b33a; border-radius: 0.6mm; color: #f4d27a; font-size: 6.5pt; font-weight: 800; line-height: 1.5; }}
  .info {{ flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; }}
  .head {{ display: flex; align-items: center; gap: 2mm; }}
  .name {{ margin: 0; font-size: 14pt; font-weight: 900; letter-spacing: 0.05em; line-height: 1.25; color: #0b1d3a; }}
  .chip {{ padding: 0.1mm 2mm; background: #fbf3df; border: 1px solid rgba(200, 144, 26, 0.7); border-radius: 0.6mm; color: #8a6212; font-size: 7.5pt; font-weight: 800; line-height: 1.55; }}
  .aff {{ margin-top: 0.7mm; color: #5a6b80; font-size: 8pt; font-weight: 600; line-height: 1.4; }}
  .lbl {{ color: #8a6212; font-weight: 800; margin-right: 1.4mm; }}
  .help-title {{ margin-top: 1mm; color: #8a6212; font-size: 7.5pt; font-weight: 900; letter-spacing: 0.04em; line-height: 1.3; }}
  .help-list {{ list-style: none; margin: 0.6mm 0 0; padding: 0; display: flex; flex-direction: column; gap: 0.4mm; }}
  .help-list li {{ display: flex; gap: 2mm; color: #1c2a3f; font-size: 8.5pt; font-weight: 600; line-height: 1.35; }}
  .help-list .num {{ flex: 0 0 auto; color: #c8901a; font-size: 7.5pt; font-weight: 800; letter-spacing: 0.04em; line-height: 1.6; }}
  .help-list .text {{ flex: 1 1 auto; }}
  .side {{
    flex: 0 0 auto; width: 40mm; padding-left: 5mm;
    border-left: 1px solid #e6ebf3;
    display: flex; flex-direction: column; align-items: flex-start; gap: 1.4mm;
  }}
  .side-label {{
    padding: 0.1mm 2mm; background: #eef3fb; border: 1px solid #d5e0f0; border-radius: 0.6mm;
    color: #44536a; font-size: 7pt; font-weight: 700; letter-spacing: 0.05em; line-height: 1.6;
  }}
  .side-value {{ color: #0b1d3a; font-size: 9.5pt; font-weight: 800; line-height: 1.4; }}
</style>
</head>
<body>
  <div class="row">
    <div class="photo">
      {dummy_badge}
      <img src="data:image/jpeg;base64,{photo_b64}" alt="" />
    </div>
    <div class="info">
      <div class="head">
        <span class="name">{e(mentor['name'])}</span>
        <span class="chip">{e(mentor['title'])}</span>
      </div>
      <div class="aff"><span class="lbl">肩書</span>{e(mentor['affiliation'])}</div>
      <div class="help-title">お役に立てること</div>
      <ol class="help-list">{help_items}</ol>
    </div>
    <div class="side">
      <span class="side-label">専門分野</span>
      <span class="side-value">{e(mentor['area'])}</span>
    </div>
  </div>
</body>
</html>
"""


def build_order_template_html() -> str:
    """A4 1枚の注文PDFのひな型。紺のヘッダー帯＋下に問い合わせ先。
    中央の .rows（228mm）に、実行時にメンターの行PDFを重ねる。"""
    return f"""<!doctype html>
<html lang="ja">
<head>
<meta charset="utf-8" />
<title>挑戦者サポートメンター ご紹介</title>
<style>
  @page {{ size: A4; margin: 0; }}
  * {{ box-sizing: border-box; }}
  html, body {{ margin: 0; padding: 0; background: #ffffff; -webkit-print-color-adjust: exact; print-color-adjust: exact; }}
  body {{ font-family: "Noto Sans CJK JP", "Noto Sans JP", "Hiragino Sans", "Yu Gothic", sans-serif; color: #0b1d3a; }}
  .page {{ width: 210mm; height: 297mm; display: flex; flex-direction: column; background: #ffffff; overflow: hidden; }}
  .header {{
    flex: 0 0 auto; height: 18mm; padding: 0 16mm;
    background: #071528;
    display: flex; align-items: center; justify-content: space-between;
  }}
  .brand {{ color: #ffffff; font-size: 11.5pt; font-weight: 900; letter-spacing: 0.18em; }}
  .brand span {{ color: #e8b33a; }}
  .doc-type {{ color: rgba(255, 255, 255, 0.75); font-size: 8.5pt; font-weight: 700; letter-spacing: 0.12em; }}
  .rows {{ height: {ROWS_AREA_HEIGHT_MM}mm; }}
  .footer {{ flex: 1 1 auto; padding: 2.5mm 16mm 9mm; display: flex; flex-direction: column; justify-content: flex-end; }}
  .contact {{ display: flex; align-items: center; gap: 4mm; padding: 2.2mm 3.2mm; background: #f4f7fb; border: 1px solid #dfe7f2; border-radius: 1.5mm; }}
  .contact-title {{ flex: 0 0 auto; color: #0b1d3a; font-size: 8pt; font-weight: 900; letter-spacing: 0.05em; }}
  .contact-body {{ flex: 1 1 auto; min-width: 0; color: #1c2a3f; font-size: 7.5pt; line-height: 1.5; word-break: auto-phrase; }}
  .contact-body .url {{ display: block; margin: 0.2mm 0; color: #0b1d3a; font-size: 8pt; font-weight: 800; overflow-wrap: anywhere; }}
  .contact-body .mail {{ color: #44536a; }}
  .note {{ margin-top: 2mm; padding: 1.8mm 3mm; background: #fbf3df; border: 1px solid rgba(200, 144, 26, 0.55); border-left: 1.1mm solid #c8901a; border-radius: 1mm; color: #5a420f; font-size: 7pt; line-height: 1.55; }}
  .note strong {{ color: #8a6212; font-weight: 800; }}
  .footer-bottom {{ display: flex; align-items: center; justify-content: space-between; gap: 6mm; margin-top: 2mm; color: #8993a3; font-size: 6.5pt; line-height: 1.5; }}
</style>
</head>
<body>
  <div class="page">
    <div class="header">
      <div class="brand">KAMO <span>FUNDING</span></div>
      <div class="doc-type">挑戦者サポートメンター ご紹介</div>
    </div>
    <div class="rows"></div>
    <div class="footer">
      <div class="contact">
        <div class="contact-title">お問い合わせ方法</div>
        <div class="contact-body">
          メンターのご紹介は無料です。下記のページのフォームからお申し込みください（送信後、2営業日以内に担当よりご連絡します）。
          <span class="url">{html.escape(SITE_URL)}</span>
          <span class="mail">メールでも受け付けています：info@local-creation.com</span>
        </div>
      </div>
      <div class="note">
        <strong>現在調整中</strong>：「ダミー」表示のあるメンバーは、顔写真・氏名・肩書・プロフィールがダミー（仮データ）で、実在の人物ではありません。正式なメンバーが確定次第、順次更新します。
      </div>
      <div class="footer-bottom">
        <span>KAMOファンディング 挑戦者サポートメンター</span>
        <span>{html.escape(SITE_URL)}</span>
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

        # 2026-12-18 t iku指示: 注文PDF＝チェックしたメンバーをA4 1枚にまとめる。
        # 1名分の「行」PDF（210mm×38mm）を18名分つくり、実行時に pdf-lib で A4 に重ねる。
        blocks_dir = OUT_DIR / "blocks"
        blocks_dir.mkdir(parents=True, exist_ok=True)
        for mentor in mentors:
            block_out = blocks_dir / f"{mentor['id']}.pdf"
            page.set_content(build_row_block_html(mentor), wait_until="load")
            page.pdf(
                path=str(block_out),
                width="210mm",
                height=f"{ROW_BLOCK_HEIGHT_MM}mm",
                print_background=True,
                prefer_css_page_size=True,
                margin={"top": "0", "right": "0", "bottom": "0", "left": "0"},
            )
            print(f"generated {block_out.relative_to(ROOT)}")
        template_out = OUT_DIR / "order-template.pdf"
        page.set_content(build_order_template_html(), wait_until="load")
        page.pdf(
            path=str(template_out),
            format="A4",
            print_background=True,
            prefer_css_page_size=True,
            margin={"top": "0", "right": "0", "bottom": "0", "left": "0"},
        )
        print(f"generated {template_out.relative_to(ROOT)} (A4 template)")
        browser.close()

    # 6名分がオーダーされた想定のサンプル（実行時と同じ組み立てで作る）
    subprocess.run(
        [str(ROOT / "node_modules" / ".bin" / "tsx"), "scripts/generate-mentor-example.ts"],
        cwd=ROOT,
        check=True,
    )

    print(f"done: {len(mentors)} PDFs in {OUT_DIR.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
