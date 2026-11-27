// 测试环境下的 obsidian API 桩
export const Notice = class {
  constructor(public msg: string) {}
  setMessage() { return this; }
  hide() {}
};
export const Platform = { isMobile: false, isDesktop: true };
export const TFile = class { constructor(public path = "") {} };
export const TFolder = class { constructor(public path = "") {} };
export const moment = () => ({ format: () => "" });
export function normalizePath(p: string) { return p; }
