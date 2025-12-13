/**
 * VocabularyService - 用户词汇系统
 * 
 * 基于 IndexedDB 的持久化存储，提供：
 * - 用户自定义翻译
 * - 已掌握词汇管理
 * - 学习进度追踪
 * - 例句收藏
 */

import { openDB, DBSchema, IDBPDatabase } from 'idb';
import { globalEventBus } from '@/services/eventBus';
import { formatMeaningForDisplay } from '@/utils/text';

// ============ 数据类型定义 ============

/** 单词状态 
 * - custom: 用户修改了释义，但未加入生词本复习队列
 * - learning: 加入生词本，正在学习
 * - mastered: 已掌握，从复习队列移除
 * - ignored: 忽略，不显示
 * - deleted: 已删除
 */
export type WordStatus = 'custom' | 'learning' | 'mastered' | 'ignored' | 'deleted';

/** 上下文例句 */
/** 上下文例句 */
export interface WordContext {
  id: string;          // 唯一ID
  sourceBook: string;  // 书名/ID (原 sourceId)
  sourceTitle?: string;// 书名 (可读标题)
  text: string;        // 完整的例句文本 (原 sentence)
  translation?: string;// 例句翻译/备注
  highlightRange: { start: number; end: number }; // 单词在句子中的位置
  timestamp: number;   // 收藏时间
}

/** 用户词汇记录 */
export interface UserWord {
  word: string;                  // 单词原形 (lower case, primary key)
  status: WordStatus;            // 学习状态
  proficiency: number;           // 0~5 熟练度
  selectedMeanings: string[];    // 用户勾选的释义
  customMeanings?: string[];     // 用户自定义/编辑的释义
  displayMeaning?: string;       // 预处理后的显示文本 (无前缀, 用于 CSS 注入)
  customNote?: string;           // 用户笔记
  contexts: WordContext[];       // 关联例句
  createdAt: number;             // 首次添加时间
  updatedAt: number;             // 最后修改时间
  tags: string[];                // 标签
}

/** IndexedDB Schema */
interface VocabularyDB extends DBSchema {
  user_vocabulary: {
    key: string;
    value: UserWord;
    indexes: {
      'by-status': WordStatus;
      'by-updated': number;
      'by-created': number;
    };
  };
}

// ============ 常量 ============

const DB_NAME = 'readest_vocabulary';
const DB_VERSION = 1;
const STORE_NAME = 'user_vocabulary';

// ============ VocabularyService ============

class VocabularyService {
  private db: IDBPDatabase<VocabularyDB> | null = null;
  private cache: Map<string, UserWord> = new Map();
  private initialized = false;
  private initPromise: Promise<void> | null = null;

  /**
   * 初始化数据库并加载缓存
   */
  async init(): Promise<void> {
    if (this.initialized) return;
    if (this.initPromise) return this.initPromise;

    this.initPromise = this._doInit();
    await this.initPromise;
  }

  private async _doInit(): Promise<void> {
    try {
      // 打开/创建数据库
      this.db = await openDB<VocabularyDB>(DB_NAME, DB_VERSION, {
        upgrade(db) {
          // 创建对象存储
          if (!db.objectStoreNames.contains(STORE_NAME)) {
            const store = db.createObjectStore(STORE_NAME, { keyPath: 'word' });
            store.createIndex('by-status', 'status');
            store.createIndex('by-updated', 'updatedAt');
            store.createIndex('by-created', 'createdAt');
          }
        },
      });

      // 加载所有数据到内存缓存
      await this.loadCache();
      this.initialized = true;
      console.log(`[VocabularyService] 初始化完成，已加载 ${this.cache.size} 个词汇`);
    } catch (error) {
      console.error('[VocabularyService] 初始化失败:', error);
      throw error;
    }
  }

  /**
   * 从 IndexedDB 加载所有数据到内存
   * Phase 31: 改为 public 以支持跨页面同步（从生词本切换到阅读器）
   */
  async loadCache(): Promise<void> {
    if (!this.db) return;
    const allWords = await this.db.getAll(STORE_NAME);
    this.cache.clear();
    allWords.forEach(word => {
      // 简单的数据迁移逻辑：如果旧数据没有 contexts，或者结构不对，这里暂不处理（假设是新开发环境）
      // 实际上如果遇到旧数据，可能需要在此处做 adapter
      this.cache.set(word.word, word);
    });
  }

  /**
   * 获取单词（从内存缓存，同步操作）
   */
  getWord(word: string): UserWord | undefined {
    return this.cache.get(word.toLowerCase());
  }

  /**
   * 强制从 DB 重新加载指定单词（用于跨 Tab 同步）
   */
  async reloadWord(word: string): Promise<UserWord | undefined> {
    await this.init();
    if (!this.db) return undefined;
    const lower = word.toLowerCase();
    const data = await this.db.get(STORE_NAME, lower);
    if (data) {
        this.cache.set(lower, data);
        return data;
    } else {
        this.cache.delete(lower);
        return undefined;
    }
  }

  /**
   * 检查单词是否已掌握
   */
  isMastered(word: string): boolean {
    const entry = this.cache.get(word.toLowerCase());
    return entry?.status === 'mastered';
  }

  /**
   * 获取用户自定义的翻译
   */
  getSelectedMeanings(word: string): string[] | undefined {
    const entry = this.cache.get(word.toLowerCase());
    return entry?.selectedMeanings;
  }

  private notifyUpdate(word: string, action: 'update' | 'delete', data?: UserWord) {
    if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('vocabulary-updated', {
            detail: { word, action, data }
        }));
    }
    // 全链路同步: 广播到其他 Tab / 窗口
    globalEventBus.emit({ type: 'REFRESH_WORD', word, action });
  }

  /**
   * 添加或更新单词
   */
  async upsertWord(word: string, updates: Partial<Omit<UserWord, 'word' | 'createdAt'>>): Promise<UserWord> {
    await this.init();
    const key = word.toLowerCase();
    const now = Date.now();
    
    const existing = this.cache.get(key);
    const newRecord: UserWord = existing
      ? {
          ...existing,
          ...updates,
          updatedAt: now,
        }
      : {
          word: key,
          status: 'learning',
          proficiency: 0,
          selectedMeanings: [],
          contexts: [],
          createdAt: now,
          updatedAt: now,
          tags: [],
          ...updates,
        };

    // 更新缓存
    this.cache.set(key, newRecord);
    
    // 自动计算 displayMeaning (CSS 注入用)
    newRecord.displayMeaning = (newRecord.selectedMeanings || [])
      .map(m => formatMeaningForDisplay(m))
      .join('，');
    
    // 异步写入数据库
    if (this.db) {
      await this.db.put(STORE_NAME, newRecord);
    }

    this.notifyUpdate(key, 'update', newRecord);
    return newRecord;
  }

  /**
   * 更新用户选择的释义
   */
  async updateSelectedMeanings(word: string, meanings: string[]): Promise<void> {
    await this.upsertWord(word, { selectedMeanings: meanings });
  }

  /**
   * 标记为已掌握
   */
  async markAsMastered(word: string): Promise<void> {
    await this.upsertWord(word, { status: 'mastered', proficiency: 5 });
  }

  /**
   * 标记为学习中（取消已掌握）
   */
  async markAsLearning(word: string): Promise<void> {
    await this.upsertWord(word, { status: 'learning' });
  }

  /**
   * 添加例句
   */
  async addContext(
    word: string, 
    sourceBook: string, 
    text: string, 
    highlightRange: { start: number; end: number } = { start: 0, end: 0 },
    sourceTitle?: string,
    translation?: string
  ): Promise<void> {
    const entry = this.cache.get(word.toLowerCase());
    const contexts = entry?.contexts || [];
    
    // 避免完全重复 (检查 text 和 sourceBook)
    // 增强去重：去除首尾空格，忽略大小写 (虽然 text 应该是原文，但为了防抖)
    const normalizedText = text.trim();
    if (!contexts.some(c => c.text.trim() === normalizedText && c.sourceBook === sourceBook)) {
      contexts.push({
        id: crypto.randomUUID(),
        sourceBook,
        sourceTitle,
        text,
        translation,
        highlightRange,
        timestamp: Date.now(),
      });
      await this.upsertWord(word, { contexts });
    }
  }

  /**
   * 删除单词
   */
  async deleteWord(word: string): Promise<void> {
    await this.init();
    const key = word.toLowerCase();
    this.cache.delete(key);
    if (this.db) {
      await this.db.delete(STORE_NAME, key);
    }
    this.notifyUpdate(key, 'delete');
  }

  /**
   * Phase 49B: 清理所有 custom 状态但无释义的词汇（污染数据）
   * 返回被删除的词汇数量
   */
  async cleanupEmptyCustomWords(): Promise<number> {
    await this.init();
    const allWords = this.getAllWords('custom');
    let deleted = 0;
    
    for (const w of allWords) {
      if (!w.selectedMeanings || w.selectedMeanings.length === 0) {
        await this.deleteWord(w.word);
        deleted++;
      }
    }
    
    return deleted;
  }



  /**
   * 获取所有词汇（按状态筛选）
   */
  getAllWords(status?: WordStatus): UserWord[] {
    const all = Array.from(this.cache.values());
    if (status) {
      return all.filter(w => w.status === status);
    }
    return all;
  }

  /**
   * Phase 26-B: 获取所有需要标记的词（高性能 Set）
   * 只包含 learning 和 custom 状态的词（mastered 的不需要标记）
   * 直接从内存缓存读取，O(n) 操作，极快
   */
  getAllWordsSet(): Set<string> {
    const result = new Set<string>();
    for (const [word, data] of this.cache) {
      if (data.status === 'learning' || data.status === 'custom') {
        result.add(word.toLowerCase());
      }
    }
    return result;
  }

  /**
   * 获取学习中的词汇数量
   */
  getLearningCount(): number {
    return this.getAllWords('learning').length;
  }

  /**
   * 获取已掌握的词汇数量
   */
  getMasteredCount(): number {
    return this.getAllWords('mastered').length;
  }

  /**
   * 批量检查单词状态（用于渲染优化）
   */
  batchCheck(words: string[]): Map<string, UserWord | undefined> {
    const result = new Map<string, UserWord | undefined>();
    words.forEach(w => {
      result.set(w, this.cache.get(w.toLowerCase()));
    });
    return result;
  }

  /**
   * 导出所有数据（用于备份）
   */
  exportData(): UserWord[] {
    return Array.from(this.cache.values());
  }

  /**
   * 导入数据
   */
  async importData(words: UserWord[]): Promise<void> {
    await this.init();
    for (const word of words) {
      await this.upsertWord(word.word, word);
    }
  }

  /**
   * 更新例句信息 (如翻译/备注)
   */
  async updateContext(word: string, contextId: string, updates: Partial<WordContext>): Promise<void> {
    const entry = this.cache.get(word.toLowerCase());
    if (!entry || !entry.contexts) return;

    const contexts = entry.contexts.map(c => {
      if (c.id === contextId) {
        return { ...c, ...updates };
      }
      return c;
    });

    await this.upsertWord(word, { contexts });
  }

  /**
   * 清理重复的例句
   */
  async cleanupContexts(word: string): Promise<number> {
    const entry = this.cache.get(word.toLowerCase());
    if (!entry || !entry.contexts) return 0;
    
    const unique = new Map<string, WordContext>();
    entry.contexts.forEach(ctx => {
        const key = `${ctx.sourceBook}-${ctx.text.trim().toLowerCase()}`;
        if (!unique.has(key)) {
            unique.set(key, ctx);
        }
    });

    if (unique.size < entry.contexts.length) {
        const cleaned = Array.from(unique.values());
        await this.upsertWord(word, { contexts: cleaned });
        console.log(`[VocabularyService] 清理了 ${entry.contexts.length - unique.size} 个重复例句: ${word}`);
        return entry.contexts.length - unique.size;
    }
    return 0;
  }
}

// 导出单例
export const vocabularyService = new VocabularyService();
