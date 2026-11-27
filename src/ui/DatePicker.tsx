import React, { useState } from "react";
import { Icon } from "./common";

const WEEK = ["一", "二", "三", "四", "五", "六", "日"];
const pad = (n: number) => String(n).padStart(2, "0");

export function fmtYmd(ms: number) {
  const d = new Date(ms);
  return `${d.getFullYear()}/${pad(d.getMonth() + 1)}/${pad(d.getDate())}`;
}

export function parseDateText(text: string): number | null {
  const t = text.trim();
  if (!t) return null;
  const m = t.match(/^(\d{4})[-/.](\d{1,2})(?:[-/.](\d{1,2}))?(?:[ T](\d{1,2}):(\d{2}))?$/);
  if (m) {
    const d = new Date(
      Number(m[1]),
      Number(m[2]) - 1,
      m[3] ? Number(m[3]) : 1,
      m[4] ? Number(m[4]) : 0,
      m[5] ? Number(m[5]) : 0
    );
    return isNaN(d.getTime()) ? null : d.getTime();
  }
  const raw = new Date(t);
  return isNaN(raw.getTime()) ? null : raw.getTime();
}

/** 语雀样式的日期面板：‹‹ ‹ 2024年 10月 › ›› / 一~日 / 绿色圆形选中 / 底部「今天」 */
export function DatePop({
  value,
  withTime,
  onPick,
  width = 280,
}: {
  value: number | null;
  withTime?: boolean;
  onPick: (ms: number | null) => void;
  width?: number;
}) {
  const base = value ? new Date(value) : new Date();
  const [cursor, setCursor] = useState(new Date(base.getFullYear(), base.getMonth(), 1));
  const [time, setTime] = useState(`${pad(base.getHours())}:${pad(base.getMinutes())}`);

  const y = cursor.getFullYear();
  const m = cursor.getMonth();
  const first = new Date(y, m, 1);
  const offset = (first.getDay() + 6) % 7;
  const days = new Date(y, m + 1, 0).getDate();
  const cells: { date: Date; mute: boolean }[] = [];
  for (let i = 0; i < offset; i++) {
    const d = new Date(y, m, 1 - (offset - i));
    cells.push({ date: d, mute: true });
  }
  for (let i = 1; i <= days; i++) cells.push({ date: new Date(y, m, i), mute: false });
  while (cells.length % 7 !== 0) {
    const last = cells[cells.length - 1].date;
    cells.push({ date: new Date(last.getFullYear(), last.getMonth(), last.getDate() + 1), mute: true });
  }
  while (cells.length < 42) {
    const last = cells[cells.length - 1].date;
    cells.push({ date: new Date(last.getFullYear(), last.getMonth(), last.getDate() + 1), mute: true });
  }

  const today = new Date();
  const same = (a: Date, b: Date) =>
    a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
  const sel = value ? new Date(value) : null;

  const emit = (d: Date) => {
    const [hh, mm] = time.split(":").map(Number);
    const next = new Date(d.getFullYear(), d.getMonth(), d.getDate(), withTime ? hh || 0 : 0, withTime ? mm || 0 : 0);
    onPick(next.getTime());
  };

  return (
    <div className="yq-datepop" style={{ width }}>
      <div className="yq-dp-head">
        <button className="yq-dp-nav" title="上一年" onClick={() => setCursor(new Date(y - 1, m, 1))}>
          <Icon name="chevrons-left" size={16} />
        </button>
        <button className="yq-dp-nav" title="上个月" onClick={() => setCursor(new Date(y, m - 1, 1))}>
          <Icon name="chevron-left" size={16} />
        </button>
        <span className="yq-dp-title">
          {y}年 {m + 1}月
        </span>
        <button className="yq-dp-nav" title="下个月" onClick={() => setCursor(new Date(y, m + 1, 1))}>
          <Icon name="chevron-right" size={16} />
        </button>
        <button className="yq-dp-nav" title="下一年" onClick={() => setCursor(new Date(y + 1, m, 1))}>
          <Icon name="chevrons-right" size={16} />
        </button>
      </div>

      <div className="yq-dp-week">
        {WEEK.map((w) => (
          <span key={w}>{w}</span>
        ))}
      </div>

      <div className="yq-dp-grid">
        {cells.map((c, i) => {
          const isSel = !!sel && same(c.date, sel);
          const isToday = same(c.date, today);
          return (
            <button
              key={i}
              className={
                "yq-dp-day" + (c.mute ? " is-mute" : "") + (isSel ? " is-sel" : "") + (isToday ? " is-today" : "")
              }
              onClick={() => emit(c.date)}
            >
              {c.date.getDate()}
            </button>
          );
        })}
      </div>

      {withTime && (
        <div className="yq-dp-time">
          <span>时间</span>
          <input value={time} onChange={(e) => setTime(e.target.value)} placeholder="HH:mm" />
        </div>
      )}

      <div className="yq-dp-foot">
        <button
          className="yq-dp-today"
          onClick={() => {
            setCursor(new Date(today.getFullYear(), today.getMonth(), 1));
            emit(today);
          }}
        >
          今天
        </button>
        {value != null && (
          <button className="yq-dp-clear" onClick={() => onPick(null)}>
            清除
          </button>
        )}
      </div>
    </div>
  );
}
