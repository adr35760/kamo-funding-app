'use client';

import { useLayoutEffect, useRef, useState } from 'react';

/**
 * 実績の数字を、画面に入ったときに 0 → 目標値へカウントアップ表示する（2026-12-30 t iku指示）。
 *
 * - 対象：トップページの実績の数字（FVの3つ・実績バナー）。
 * - サーバーHTMLには**最終値**をそのまま出す（JS無し・検索エンジン・初回描画で数字が欠けない）。
 * - 画面内に入った瞬間に 0 からカウントアップする。一度だけ動く。
 * - `prefers-reduced-motion: reduce` の環境では動かさない（最終値をそのまま表示）。
 * - "約16.68億円" のような文字列も、先頭の非数字（約）・数値（16.68）・末尾（億円）に分け、
 *   数値部分だけを動かす（小数の桁数は元の表記に合わせる）。
 */

type Parsed = {
  prefix: string;
  target: number;
  suffix: string;
  decimals: number;
};

export function parseCountUpValue(value: string): Parsed | null {
  const m = value.match(/^(\D*?)(\d[\d,]*(?:\.\d+)?)(.*)$/);
  if (!m) return null;
  const raw = m[2].replace(/,/g, '');
  const decimals = (raw.split('.')[1] ?? '').length;
  const target = Number(raw);
  if (!Number.isFinite(target)) return null;
  return { prefix: m[1], target, suffix: m[3], decimals };
}

const DURATION_MS = 1400;

function formatValue(n: number, decimals: number): string {
  return n.toFixed(decimals);
}

export default function CountUpValue({
  value,
  className,
}: {
  /** 表示する最終値（例: "577", "19.5", "約16.68億円", "93.7%"） */
  value: string;
  className?: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const parsed = parseCountUpValue(value);
  const [text, setText] = useState(() =>
    parsed ? formatValue(parsed.target, parsed.decimals) : value
  );
  const startedRef = useRef(false);

  // 初期表示は最終値（SSRと同じ）。画面内にあるときだけ、描画前に 0 にしてから動かす。
  useLayoutEffect(() => {
    if (!parsed) return;
    const el = ref.current;
    if (!el) return;
    if (typeof window === 'undefined') return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const rect = el.getBoundingClientRect();
    const inView = rect.top < window.innerHeight && rect.bottom > 0;

    const run = () => {
      if (startedRef.current) return;
      startedRef.current = true;
      const start = performance.now();
      const tick = (now: number) => {
        const t = Math.min(1, (now - start) / DURATION_MS);
        const eased = 1 - Math.pow(1 - t, 3); // easeOutCubic
        setText(formatValue(parsed.target * eased, parsed.decimals));
        if (t < 1) {
          requestAnimationFrame(tick);
        } else {
          setText(formatValue(parsed.target, parsed.decimals));
        }
      };
      requestAnimationFrame(tick);
    };

    if (inView) {
      setText(formatValue(0, parsed.decimals));
      run();
      return;
    }

    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          io.disconnect();
          setText(formatValue(0, parsed.decimals));
          run();
        }
      },
      { threshold: 0.3 }
    );
    io.observe(el);
    return () => io.disconnect();
    // parsed は value から決まるので value だけ見る
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  if (!parsed) {
    return <span className={className}>{value}</span>;
  }

  return (
    <span ref={ref} className={className}>
      {parsed.prefix}
      {text}
      {parsed.suffix}
    </span>
  );
}
