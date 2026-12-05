// デスクトップアプリ（apps/desktop）の preload が `contextBridge` で渡す `window.bellup` の型
// （docs/designdoc/reply-draft.md の「デスクトップアプリと画面の取り決め」）。
// 画面は `window.bellup` があるときだけデスクトップの機能を使い、なければブラウザーとして動く。

export type BellupBridge = {
  readClipboardText(): Promise<string>;
  writeClipboardText(text: string): Promise<void>;
  /** ショートカットでウィンドウが前面に出たときに呼ばれる。解除する関数を返す */
  onOpened(listener: () => void): () => void;
  /** Esc で閉じる */
  hide(): Promise<void>;
};

declare global {
  interface Window {
    /** デスクトップアプリの中で開いたときだけある */
    bellup?: BellupBridge;
  }
}
