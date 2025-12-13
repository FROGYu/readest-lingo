import type { Transformer } from './types';
import type { DictEntry } from '@/services/dictionaryService';
import { vocabularyService } from '@/services/vocabularyService';
import { formatMeaningForDisplay } from '@/utils/text';
/**
 * 行内翻译 Transformer (Relingo 式)
 * 
 * 使用批量查询优化性能：
 * 1. Scan: 提取所有不重复单词
 * 2. Query: 批量查询词典
 * 3. Filter: 根据用户水平过滤
 * 4. Inject: 只为生词注入标记
 */

// ============================================
// 用户英语水平分级系统
// ============================================

/**
 * 用户英语水平等级
 * 数值表示"已掌握词汇量"的词频阈值
 * 词频(frq)低于阈值的词视为"已掌握"，不显示翻译
 */
export enum UserProficiencyLevel {
  /** 初学者/小学：约掌握 1000 词 */
  BEGINNER = 1000,
  /** 高中/四级：约掌握 4000 词 */
  INTERMEDIATE = 4000,
  /** 六级/考研：约掌握 6000 词 */
  UPPER_INTERMEDIATE = 6000,
  /** 雅思/托福：约掌握 10000 词 */
  ADVANCED = 10000,
  /** 母语/专家：约掌握 15000+ 词 */
  NATIVE = 15000,
}

/**
 * 当前用户水平（默认为高中/四级水平）
 * TODO: 后续从 ViewSettings 中读取，支持 UI 配置
 */
let currentUserLevel: number = UserProficiencyLevel.INTERMEDIATE;

/**
 * 设置用户水平
 */
export const setUserLevel = (level: number) => {
  currentUserLevel = level;
  console.log(`[InlineTranslation] 用户水平设置为: ${level}`);
};

/**
 * 获取当前用户水平
 */
export const getUserLevel = () => currentUserLevel;

/**
 * 最小词长（低于此长度的词不翻译）
 */
const MIN_WORD_LENGTH = 4;

/**
 * 基本停用词（代词、冠词、介词等，无论水平都不翻译）
 */
const BASIC_STOP_WORDS = new Set([
  // 代词
  'i', 'me', 'my', 'mine', 'you', 'your', 'he', 'him', 'his', 'she', 'her',
  'it', 'its', 'we', 'us', 'our', 'they', 'them', 'their', 'this', 'that',
  'these', 'those', 'who', 'whom', 'which', 'what', 'whose',
  // 冠词
  'a', 'an', 'the',
  // 介词
  'in', 'on', 'at', 'to', 'for', 'of', 'with', 'by', 'from', 'up', 'about',
  'into', 'over', 'after', 'out', 'off', 'under',
  // 连词
  'and', 'but', 'or', 'nor', 'so', 'yet', 'as', 'if', 'when', 'than',
  // 助动词
  'is', 'am', 'are', 'was', 'were', 'be', 'been', 'being',
  'have', 'has', 'had', 'do', 'does', 'did',
  'will', 'would', 'shall', 'should', 'may', 'might', 'must', 'can', 'could',
]);

/**
 * 检查单词是否应该被基础过滤（不翻译）
 * 这是预过滤，在查词之前执行
 */
const shouldPreFilter = (word: string): boolean => {
  const lowerWord = word.toLowerCase();
  
  // 1. 过滤短词
  if (lowerWord.length < MIN_WORD_LENGTH) {
    return true;
  }
  
  // 2. 过滤基本停用词
  if (BASIC_STOP_WORDS.has(lowerWord)) {
    return true;
  }
  
  return false;
};

/**
 * 检查词条是否应该显示翻译（基于词频过滤）
 * 这是后过滤，在查词之后执行
 * @param entry 词典条目
 * @returns true = 显示翻译（生词），false = 不显示（已掌握）
 */
const shouldShowTranslation = (entry: DictEntry): boolean => {
  const frq = entry.frq;
  
  // 如果没有词频数据，默认显示翻译（保守策略）
  if (frq === undefined || frq === null) {
    return true;
  }
  
  // 词频 > 用户水平阈值 = 生词，显示翻译
  // 词频 <= 用户水平阈值 = 已掌握，不显示
  return frq > currentUserLevel;
};

/**
 * Mock 词典 - 用于 UI 原型验证
 * 后续将替换为 ECDICT 或欧陆词典
 */
const MOCK_DICTIONARY: Record<string, string> = {
  // 常见难词示例
  'adventure': '冒险',
  'mysterious': '神秘的',
  'extraordinary': '非凡的',
  'fascinating': '迷人的',
  'magnificent': '壮丽的',
  'tremendous': '巨大的',
  'astonishing': '令人惊讶的',
  'remarkable': '显著的',
  'peculiar': '奇特的',
  'brilliant': '辉煌的',
  'gorgeous': '华丽的',
  'splendid': '极好的',
  'marvelous': '奇妙的',
  'spectacular': '壮观的',
  'incredible': '难以置信的',
  'enormous': '巨大的',
  'gigantic': '巨大的',
  'colossal': '巨大的',
  'immense': '广大的',
  'vast': '广阔的',
  'ancient': '古老的',
  'medieval': '中世纪的',
  'contemporary': '当代的',
  'profound': '深刻的',
  'exquisite': '精美的',
  'eloquent': '雄辩的',
  'resilient': '有弹性的',
  'meticulous': '一丝不苟的',
  'pragmatic': '务实的',
  'ambiguous': '模糊的',
  'ubiquitous': '无处不在的',
  'ephemeral': '短暂的',
  'serendipity': '意外发现',
  'melancholy': '忧郁',
  'nostalgia': '怀旧',
  'epiphany': '顿悟',
  'labyrinth': '迷宫',
  'silhouette': '剪影',
  'phenomenon': '现象',
  'paradigm': '范式',
  'quintessential': '典型的',
  'comprehensive': '全面的',
  'sophisticated': '复杂的',
  'unprecedented': '史无前例的',
  'endeavor': '努力',
  'perseverance': '毅力',
  'determination': '决心',
  'enthusiasm': '热情',
  'curiosity': '好奇心',
  'imagination': '想象力',
  'creativity': '创造力',
  'intelligence': '智力',
  'consciousness': '意识',
  'philosophy': '哲学',
  'psychology': '心理学',
  'archaeology': '考古学',
  'anthropology': '人类学',
  'civilization': '文明',
  'revolution': '革命',
  'evolution': '进化',
  'transformation': '转变',
  'manifestation': '表现',
  'contemplation': '沉思',
  'deliberation': '深思熟虑',
  'speculation': '推测',
  'investigation': '调查',
  'exploration': '探索',
  'expedition': '远征',
  'destination': '目的地',
  'wilderness': '荒野',
  'sanctuary': '圣所',
  'cathedral': '大教堂',
  'monastery': '修道院',
  'fortress': '堡垒',
  'parliament': '议会',
  'constitution': '宪法',
  'democracy': '民主',
  'aristocracy': '贵族',
  'bureaucracy': '官僚机构',
  'hierarchy': '等级制度',
  'sovereignty': '主权',
  'independence': '独立',
  'prosperity': '繁荣',
  'adversity': '逆境',
  'calamity': '灾难',
  'catastrophe': '灾难',
  'consequences': '后果',
  'circumstances': '情况',
  'opportunity': '机会',
  'possibility': '可能性',
  'probability': '概率',
  'inevitability': '必然性',
  'little': '小的',
  'marriage': '婚姻',
  'happiness': '幸福',
  'establishment': '建立',
  'interests': '兴趣',
  'master': '主人',
  'complete': '完整的',
  'drifted': '漂移',
  'lately': '最近',
  'holmes': '福尔摩斯',
};

// 是否已检查过词典可用性
let dictChecked = false;
let dictAvailable = false;

/**
 * 批量查询词典
 * @param words 要查询的单词数组
 * @returns 包含翻译的 Map（只返回有翻译的词）
 */
/**
 * 批量查询词典
 * @param words 要查询的单词数组
 * @returns 包含翻译的 Map（只返回有翻译的词）
 */
const lookupBatch = async (words: string[]): Promise<Map<string, string>> => {
  // 1. 确保用户词库已就绪 (Single Source of Truth)
  await vocabularyService.init();
  
  // 2. 准备词典服务
  const { lookupWords: tauriLookupWords, isTauriEnvironment } = await import('@/services/dictionaryService');
  const isTauri = isTauriEnvironment();
  
  // 3. 并行获取 词典数据
  let dictEntries = new Map<string, DictEntry>();
  
  if (isTauri) {
     if (!dictChecked) {
        dictChecked = true;
        try {
           await tauriLookupWords(['test']);
           dictAvailable = true;
        } catch (e) {
           dictAvailable = false;
           console.warn('[InlineTranslation] Dict unavailable:', e);
        }
     }
     
     if (dictAvailable) {
        try {
           dictEntries = await tauriLookupWords(words);
        } catch (e) {
           console.error('[InlineTranslation] Batch lookup failed:', e);
        }
     }
  } else {
     // Mock fallback
      for (const w of words) {
          if (MOCK_DICTIONARY[w]) {
              dictEntries.set(w, { translation: MOCK_DICTIONARY[w], frq: 99999 } as DictEntry);
          }
      }
  }

  // 4. 决策渲染 (Decision Policy)
  const result = new Map<string, string>();
  let statUser = 0;
  let statDict = 0;
  let statFiltered = 0;

  for (const word of words) {
      const lowerWord = word.toLowerCase();
      
      // A. 查户口 (User Vocabulary) - 绝对优先
      const userWord = vocabularyService.getWord(lowerWord);
      
      if (userWord) {

          // A0. Phase 62: 已删除或忽略 -> 跳过用户记录，回退到字典
          // 'deleted' 意味着用户不想要自定义设置，但字典词仍应显示默认翻译
          if (userWord.status === 'deleted' || userWord.status === 'ignored') {
              // 不处理，让流程走到 B 段查字典
          }
          // A1. 已掌握 -> 仍创建 mark 但不显示翻译
          else if (userWord.status === 'mastered') {
              result.set(lowerWord, '');  // 空翻译，mark 会有 mastered class
              continue;
          }
          // A2. 用户已选释义 -> 显示所有选中项
          else if (userWord.status === 'learning' || userWord.status === 'custom') {
              let displayText = '';
              if (userWord.selectedMeanings && userWord.selectedMeanings.length > 0) {
                  displayText = userWord.selectedMeanings
                      .map(m => formatMeaningForDisplay(m))
                      .join('，');
              }
              
              result.set(lowerWord, displayText);
              statUser++;
              continue; // 命中即走
          }
      }
      // B. 查字典 (Dictionary) - 兜底
      const entry = dictEntries.get(lowerWord);
      if (entry) {
          // B1. 词频过滤
          if (!shouldShowTranslation(entry)) {
              statFiltered++;
              continue;
          }
          
          // B2. 提取最佳释义 (Default)
          const def = extractBestMeaning(entry.translation || '');
          if (def) {
              result.set(lowerWord, def);
              statDict++;
          }
      }
  }
  
  console.log(`[InlineTranslation] 决策统计: 用户指定=${statUser}, 字典兜底=${statDict}, 熟词过滤=${statFiltered}`);
  return result;
};

/**
 * 重新评估单词的显示状态 (Single Word Re-check)
 * 用于当单词被删除时，判断是否应该回退到字典高亮，还是彻底隐藏
 */
export const reassessWord = async (word: string): Promise<{ action: 'show' | 'hide', text?: string, status?: string }> => {
  const lower = word.toLowerCase();
  
  // 0. Pre-filter: 即使删除也不应该高亮停用词
  if (shouldPreFilter(lower)) {
      return { action: 'hide' };
  }
  
  // 1. Check User (Synchronous check from cache)
  const userWord = vocabularyService.getWord(lower);
  if (userWord) {
      // 如果状态是 ignored/deleted/mastered，则隐藏
      if (userWord.status === 'ignored' || userWord.status === 'deleted' || userWord.status === 'mastered') {
          return { action: 'hide' };
      }
      if (userWord.status === 'learning') {
          // A2. 用户已选释义 -> 显示所有选中项 (已去前缀) - 复用逻辑一致性
          let displayText = '';
          if (userWord.selectedMeanings && userWord.selectedMeanings.length > 0) {
              displayText = userWord.selectedMeanings
                  .map(m => formatMeaningForDisplay(m))
                  .join('，');
          }
          return { action: 'show', text: displayText, status: 'learning' };
      }
  }
  
  // 2. Check Dictionary (Async)
  const { lookupWords, isTauriEnvironment } = await import('@/services/dictionaryService');
  
  try {
       const isTauri = isTauriEnvironment();
       let entry: DictEntry | undefined;
       
       if (isTauri) {
           const map = await lookupWords([lower]);
           entry = map.get(lower);
       } else {
           // Mock
           if (MOCK_DICTIONARY[lower]) {
               entry = { translation: MOCK_DICTIONARY[lower], frq: 99999 } as DictEntry;
           }
       }

       if (entry) {
            // By-pass Frequency Filter: 
            // 如果用户显式删除单词，说明这是一个"意图重置"的操作。
            // 只要字典里有（且不是停用词），就应该恢复默认高亮，而不是因为频率原因被隐藏。
            // 这解决了"删除单词后无法恢复高亮"的问题。
            const def = extractBestMeaning(entry.translation || '');
            if (def) {
                 return { action: 'show', text: def, status: 'unknown' };
            }
       } else {
           console.log(`[Reassess] Word: ${lower}, No Entry Found`);
       }
   } catch(e) { console.error('[Reassess] Check failed', e); }
  
  return { action: 'hide' };
};

// 提取最佳释义的辅助函数 (从原逻辑抽离)
const extractBestMeaning = (translation: string): string => {
    if (!translation) return '';
    
    let firstMeaning = '';
    // 按换行分割
    const lines = translation.split(/[\n\r]+/);
    for (const line of lines) {
      let trimmed = line.trim();
      // 跳过纯说明性文字
      if (/^[a-z]+的(过去式|过去分词|现在分词|复数|比较级|最高级)/.test(trimmed)) continue;
      // 去除领域标签 [医] [计] 等
      trimmed = trimmed.replace(/\[[^\]]+\]/g, '').trim();
      // 去除词性前缀
      trimmed = formatMeaningForDisplay(trimmed);
      // 按逗号和分号分割
      const meanings = trimmed.split(/[,，;；]/);
      for (const m of meanings) {
        // 去除括号内的变形说明
        let cleaned = m.replace(/\([^)]*的[^)]*\)/g, '');
        cleaned = cleaned.replace(/（[^）]*的[^）]*）/g, '');
        cleaned = cleaned.replace(/\([^)]{8,}\)/g, '');
        cleaned = cleaned.replace(/（[^）]{8,}）/g, '');
        cleaned = cleaned.trim();
        // 过滤有效释义（1-10个字符）
        if (cleaned.length >= 1 && cleaned.length <= 10) {
          firstMeaning = cleaned;
          break;
        }
      }
      if (firstMeaning) break;
    }
    
    // 如果解析失败，回退到简单分割
    if (!firstMeaning) {
      firstMeaning = translation.split(/[;；,，\n]/)[0]?.trim() || translation;
      firstMeaning = formatMeaningForDisplay(firstMeaning);
      firstMeaning = firstMeaning.replace(/\[[^\]]+\]/g, '').trim();
    }
    return firstMeaning;
};

// ============================================
// 三阶段处理逻辑
// ============================================

// 单词匹配正则（3个字母以上的英文单词）
const WORD_REGEX = /\b([a-zA-Z]{3,})\b/g;

/**
 * 第一步：扫描 - 提取所有不重复的单词（已预过滤）
 */
const scanWords = (text: string): Set<string> => {
  const words = new Set<string>();
  let match;
  while ((match = WORD_REGEX.exec(text)) !== null) {
    const word = match[1]!;
    // 应用预过滤：跳过短词和停用词
    if (!shouldPreFilter(word)) {
      words.add(word.toLowerCase());
    }
  }
  WORD_REGEX.lastIndex = 0; // 重置正则状态
  return words;
};

/**
 * 第三步：注入标记 - 双层数据流架构 (Phase 23)
 * 底层：系统层 - 写入字典默认翻译到 data-trans
 * 顶层：用户层 - CSS 规则覆盖 (由 styleGenerator 处理)
 * 
 * Phase 26-B: 同时标记用户词库中的词（D键词持久化）
 */
const injectTranslations = (text: string, translations: Map<string, string>, userVocabSet?: Set<string>): string => {
  if (translations.size === 0 && (!userVocabSet || userVocabSet.size === 0)) return text;
  
  return text.replace(WORD_REGEX, (match, word) => {
    const lower = word.toLowerCase();
    
    // 优先检查翻译表（字典难词 + 用户词库）
    if (translations.has(lower)) {
      const translation = translations.get(lower) || '';
      // Phase 52: 检查是否是 mastered 状态，添加 mastered class
      const userWord = vocabularyService.getWord(lower);
      const isMastered = userWord?.status === 'mastered';
      const className = isMastered ? 'rw mastered' : 'rw';
      return `<mark class="${className}" data-w="${lower}" data-trans="${translation}">${word}</mark>`;
    }
    
    // Phase 26-B: 其次检查用户词库（D键词）
    // 这些词没有字典翻译，但需要被标记以便 CSS 规则生效
    if (userVocabSet && userVocabSet.has(lower)) {
      return `<mark class="rw" data-w="${lower}" data-trans="">${word}</mark>`;
    }
    
    return match;
  });
};

/**
 * 在 HTML 内容中应用行内翻译（优化版）
 * 使用批量查询减少查表次数
 */
const applyInlineTranslation = async (html: string): Promise<string> => {
  // 检查是否已经处理过（防止重复添加翻译）
  // 如果已经有 mark.rw 标签，说明已经处理过了
  if (html.includes('class="rw"') || html.includes("class='rw'") || html.includes('class="rw ')) {
    console.log('[InlineTranslation] 内容已包含翻译标记，跳过处理');
    return html;
  }
  
  // 移除 XML 声明头（防止被当作正文处理）
  const cleanedHtml = html.replace(/<\?xml[^>]*\?>/gi, '');
  
  // 保护特殊标签内的内容
  const protectedTags = ['script', 'style', 'pre', 'code', 'svg', 'math'];
  
  // 提取文本区域（排除 HTML 标签）
  const textSegments: { start: number; end: number; text: string }[] = [];
  let lastIndex = 0;
  
  const tagRegex = /<\/?([a-zA-Z][a-zA-Z0-9]*)[^>]*>/g;
  const protectedRegex = new RegExp(
    `<(${protectedTags.join('|')})[^>]*>[\\s\\S]*?<\\/\\1>`,
    'gi'
  );
  
  // 标记保护区域
  const protectedRanges: { start: number; end: number }[] = [];
  let protectedMatch;
  while ((protectedMatch = protectedRegex.exec(cleanedHtml)) !== null) {
    protectedRanges.push({
      start: protectedMatch.index,
      end: protectedMatch.index + protectedMatch[0].length,
    });
  }
  
  const isProtected = (index: number): boolean => {
    return protectedRanges.some((range) => index >= range.start && index < range.end);
  };
  
  // 收集所有文本片段
  let match;
  while ((match = tagRegex.exec(cleanedHtml)) !== null) {
    if (match.index > lastIndex && !isProtected(lastIndex)) {
      textSegments.push({
        start: lastIndex,
        end: match.index,
        text: cleanedHtml.slice(lastIndex, match.index),
      });
    }
    lastIndex = match.index + match[0].length;
  }
  
  // 处理最后的文本
  if (lastIndex < cleanedHtml.length && !isProtected(lastIndex)) {
    textSegments.push({
      start: lastIndex,
      end: cleanedHtml.length,
      text: cleanedHtml.slice(lastIndex),
    });
  }
  
  // === 第一步：扫描所有文本，提取不重复单词 ===
  const allWords = new Set<string>();
  for (const segment of textSegments) {
    const words = scanWords(segment.text);
    words.forEach((w) => allWords.add(w));
  }
  
  console.log(`[InlineTranslation] 扫描到 ${allWords.size} 个不重复单词`);
  
  // === 第二步：批量查询词典 ===
  const translations = await lookupBatch(Array.from(allWords));
  console.log(`[InlineTranslation] 批量查询命中 ${translations.size} 个翻译`);
  
  // Phase 26-B: 获取用户词库（高性能 Set）
  const userVocabSet = vocabularyService.getAllWordsSet();
  console.log(`[InlineTranslation] 用户词库 ${userVocabSet.size} 个词`);
  
  if (translations.size === 0 && userVocabSet.size === 0) {
    return cleanedHtml; // 无需修改
  }
  
  // === 第三步：注入翻译 ===
  let result = '';
  let currentIndex = 0;
  
  for (const segment of textSegments) {
    // 添加段落之前的内容（HTML 标签等）
    result += cleanedHtml.slice(currentIndex, segment.start);
    // 注入翻译 (同时标记字典难词和用户词库词)
    result += injectTranslations(segment.text, translations, userVocabSet);
    currentIndex = segment.end;
  }
  
  // 添加剩余内容
  result += cleanedHtml.slice(currentIndex);
  
  return result;
};

// ============================================
// Transformer 导出
// ============================================

export const inlineTranslationTransformer: Transformer = {
  name: 'inlineTranslation',

  transform: async (ctx) => {
    // 检查是否启用行内翻译
    if (!ctx.viewSettings.inlineTranslation) {
      return ctx.content;
    }
    
    // 只处理英文内容
    const language = ctx.primaryLanguage || '';
    const isEnglishContent = language.startsWith('en') || !language;
    
    if (!isEnglishContent) {
      console.log('[InlineTranslation] 跳过非英文内容:', language);
      return ctx.content;
    }
    
    console.log('[InlineTranslation] 开始批量处理...');
    const startTime = performance.now();
    
    const result = await applyInlineTranslation(ctx.content);
    
    const elapsed = performance.now() - startTime;
    console.log(`[InlineTranslation] 处理完成，耗时 ${elapsed.toFixed(2)}ms`);
    
    return result;
  },
};

// 导出词典接口，便于后续扩展
export const dictionary = {
  lookupBatch,
};
