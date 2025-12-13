/**
 * EventBus Service
 * 用于跨 Tab/窗口通信以及全应用消息广播
 */

export const SYNC_CHANNEL_NAME = 'readest-sync';

export type SyncMessage = 
  | { type: 'REFRESH_WORD'; word: string; action: 'update' | 'delete' }
  | { type: 'REFRESH_ALL' };

class GlobalEventBus {
  private channel: BroadcastChannel;
  private listeners: Set<(msg: SyncMessage) => void> = new Set();

  constructor() {
    this.channel = new BroadcastChannel(SYNC_CHANNEL_NAME);
    this.channel.onmessage = (event) => {
      this.listeners.forEach(fn => fn(event.data));
    };
  }

  /**
   * 发送广播消息
   */
  emit(msg: SyncMessage) {
    this.channel.postMessage(msg);
  }

  /**
   * 监听广播消息
   */
  on(callback: (msg: SyncMessage) => void) {
    this.listeners.add(callback);
    return () => this.listeners.delete(callback);
  }

  close() {
    this.channel.close();
  }
}

export const globalEventBus = new GlobalEventBus();
