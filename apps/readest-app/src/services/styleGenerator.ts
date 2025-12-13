/**
 * VocabularyStyleService - 动态 CSS 样式生成器
 * 
 * 根据用户词汇数据生成 CSS 规则，用于行内翻译显示。
 * 通过 CSS 注入机制实现毫秒级同步，无需遍历 DOM。
 */

import type { UserWord } from './vocabularyService';
import { formatMeaningForDisplay } from '@/utils/text';

/**
 * CSS 变量配置 (可由主题系统覆盖)
 */
const CSS_VARS = {
  color: 'var(--itr-color, #a78bfa)',
  fontSize: 'var(--itr-font-size, 0.75em)',
  opacity: 'var(--itr-opacity, 0.85)',
};

/**
 * 生成基础样式 (只需注入一次)
 * 复原经典紫色行内翻译风格
 */
export const generateBaseStyles = (): string => {
  return `
/* Readest Vocabulary Styles - Base */
mark.rw {
  background-color: transparent !important;
  color: inherit;
  text-decoration: none;
  border-bottom: 1px dashed ${CSS_VARS.color};
  position: relative;
  display: inline;
  padding: 0;
  margin: 0;
}

/* 翻译文字 - 定位样式，内容由 style.ts 的 attr(data-trans) 提供 */
/* Phase 38: 移除 content:none，避免覆盖 style.ts 的默认规则 */
mark.rw::after {
  /* content 由 style.ts 设置为 attr(data-trans)，或由动态规则覆盖 */
  position: absolute;
  left: 50%;
  transform: translateX(-50%);
  bottom: 100%;
  margin-bottom: 2px;
  font-size: ${CSS_VARS.fontSize};
  color: ${CSS_VARS.color};
  opacity: ${CSS_VARS.opacity};
  white-space: nowrap;
  pointer-events: none;
  z-index: 10;
  font-weight: normal;
  line-height: 1;
}

/* 纯高亮模式 (无翻译文字，只有下划线) */
mark.rw.pure-highlight::after {
  content: none;
}

/* 已掌握 (无下划线无翻译) */
mark.rw.mastered {
  border-bottom: none;
}
mark.rw.mastered::after {
  content: none;
}
`;
};

/**
 * 转义 CSS content 中的特殊字符
 */
const escapeCSS = (str: string): string => {
  return str
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\n/g, '\\A ')
    .replace(/\r/g, '');
};

/**
 * 根据用户词汇生成动态 CSS 规则
 * 
 * @param words 用户词汇数组
 * @returns CSS 字符串
 */
export const generateVocabularyStyles = (words: UserWord[]): string => {
  const rules: string[] = [];
  
  for (const w of words) {
    // 跳过已删除/已忽略的词 -> 回退到系统默认 (data-trans)
    if (w.status === 'deleted' || w.status === 'ignored') {
      continue;
    }
    
    // 计算用户翻译
    const meaning = w.displayMeaning || 
      (w.selectedMeanings && w.selectedMeanings.length > 0
        ? w.selectedMeanings.map(m => formatMeaningForDisplay(m)).join('，')
        : '');
    
    // 已掌握 (Mastered): 移除下划线和翻译 (完全干净)
    if (w.status === 'mastered') {
      rules.push(
        `.rw[data-w="${w.word}"] { border-bottom: none; }`
      );
      rules.push(
        `.rw[data-w="${w.word}"]::after { content: none; }`
      );
      continue;
    }
    
    // Custom 或 Learning 状态：只要有 displayMeaning 就渲染
    // Phase 24: "选义即显示" - 不管是否收藏，只要选了意思就显示
    if (w.status === 'custom' || w.status === 'learning') {
      if (meaning && meaning.trim()) {
        // 有翻译：生成 ::after 内容（括号式）
        rules.push(
          `.rw[data-w="${w.word}"]::after { content: " (${escapeCSS(meaning)})"; }`
        );
      }
      // Phase 42: 移除无释义时的 border-bottom:none 规则
      // 让这些词回退到 style.ts 的默认样式（有下划线）
      // 词典词应该保持下划线直到用户明确标记熟知
    }
  }
  
  return rules.join('\n');
};

/**
 * 组合完整样式表
 * Phase 39: 不再包含 base styles，因为 style.ts 已提供基础样式
 * 只注入动态规则避免样式冲突
 */
export const generateFullStylesheet = (words: UserWord[]): string => {
  return `/* Readest Dynamic Vocabulary Rules */\n${generateVocabularyStyles(words)}`;
};
