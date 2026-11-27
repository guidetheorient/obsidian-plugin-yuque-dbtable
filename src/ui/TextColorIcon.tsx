import * as React from "react";

/**
 * 双色「文本颜色」图标（语雀同款：黑色 A + 红色下划线）。
 *
 * 来源：几何路径取自 `@ant-design/icons` 的 `FontColorsOutlined`
 * （`@ant-design/icons-svg/es/asn/FontColorsOutlined.js`，MIT），
 * 该图标本身是「A + 下划线」两条独立子路径，这里按子路径拆开、
 * 只把下划线换成红色，A 跟随 `currentColor`。
 * 不重新绘制形状，也不引入新依赖。
 */
const UNDERLINE =
  "M904 816H120c-4.4 0-8 3.6-8 8v80c0 4.4 3.6 8 8 8h784c4.4 0 8-3.6 8-8v-80c0-4.4-3.6-8-8-8z";
const LETTER_A =
  "M253.7 736h85c4.2 0 8-2.7 9.3-6.8l53.7-166h219.2l53.2 166c1.3 4 5 6.8 9.3 6.8h89.1c1.1 0 2.2-.2 3.2-.5a9.7 9.7 0 006-12.4L573.6 118.6a9.9 9.9 0 00-9.2-6.6H462.1c-4.2 0-7.9 2.6-9.2 6.6L244.5 723.1c-.4 1-.5 2.1-.5 3.2-.1 5.3 4.3 9.7 9.7 9.7z";
const A_HOLE = "M509.6 219.9h4.1l83.8 263.8H424.9l84.7-263.8z";

export function TextColorIcon({ size = 16 }: { size?: number }) {
  return (
    <svg
      viewBox="64 64 896 896"
      width={size}
      height={size}
      fill="currentColor"
      focusable="false"
      aria-hidden="true"
    >
      <path d={UNDERLINE} fill="#e4495b" />
      <path d={LETTER_A + A_HOLE} />
    </svg>
  );
}
