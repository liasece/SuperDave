// 玩法只依赖输入数据。浏览器适配器可以提供阻止页面默认行为的回调。
export interface KeyInput {
  code: string;
  key?: string;
  type?: string;
  repeat?: boolean;
  preventDefault?(): void;
}

export interface WheelInput {
  deltaY: number;
  preventDefault?(): void;
}
