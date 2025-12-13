import type { Transformer } from './types';

/**
 * 仿生阅读 Transformer
 * 
 * 将英文单词的前半部分加粗，帮助读者快速阅读。
 * 原理：人眼在阅读时主要关注单词的前几个字母，加粗前半部分可以加速阅读。
 */

/**
 * 计算需要加粗的字符数
 * 规则：
 * - 1-2 字符：加粗 1 个
 * - 3-4 字符：加粗 2 个
 * - 5-6 字符：加粗 3 个
 * - 7+ 字符：加粗约 40%
 */
const getBoldLength = (wordLength: number): number => {
  if (wordLength <= 2) return 1;
  if (wordLength <= 4) return 2;
  if (wordLength <= 6) return 3;
  return Math.ceil(wordLength * 0.4);
};

/**
 * 检查是否为英文单词（只包含字母）
 */
const isEnglishWord = (word: string): boolean => {
  return /^[a-zA-Z]+$/.test(word);
};

/**
 * 将单词转换为仿生阅读格式
 * 例如：reading -> <b>rea</b>ding
 */
const bionicWord = (word: string): string => {
  if (!isEnglishWord(word) || word.length < 2) {
    return word;
  }
  
  const boldLen = getBoldLength(word.length);
  const boldPart = word.slice(0, boldLen);
  const normalPart = word.slice(boldLen);
  
  return `<b class="bionic">${boldPart}</b>${normalPart}`;
};

/**
 * 处理文本节点，将英文单词转换为仿生格式
 * 保留非字母字符（空格、标点等）
 */
const processText = (text: string): string => {
  // 匹配英文单词或非单词字符
  return text.replace(/([a-zA-Z]+)|([^a-zA-Z]+)/g, (match, word, nonWord) => {
    if (word) {
      return bionicWord(word);
    }
    return nonWord || match;
  });
};

/**
 * 在 HTML 内容中应用仿生阅读
 * 只处理文本内容，不影响 HTML 标签
 */
const applyBionicReading = (html: string): string => {
  // 使用正则表达式匹配 HTML 标签和文本内容
  // 保护 <script>, <style>, <pre>, <code>, <mark> 等标签内的内容不被处理
  // <mark> 是行内翻译使用的标签，必须跳过以避免破坏翻译结构
  const protectedTags = ['script', 'style', 'pre', 'code', 'svg', 'math', 'mark'];
  
  let result = '';
  let lastIndex = 0;
  
  // 匹配 HTML 标签
  const tagRegex = /<\/?([a-zA-Z][a-zA-Z0-9]*)[^>]*>/g;
  const protectedRegex = new RegExp(
    `<(${protectedTags.join('|')})[^>]*>[\\s\\S]*?<\\/\\1>`,
    'gi'
  );
  
  // 首先保护特殊标签
  const protectedRanges: { start: number; end: number }[] = [];
  let protectedMatch;
  while ((protectedMatch = protectedRegex.exec(html)) !== null) {
    protectedRanges.push({
      start: protectedMatch.index,
      end: protectedMatch.index + protectedMatch[0].length,
    });
  }
  
  const isProtected = (index: number): boolean => {
    return protectedRanges.some((range) => index >= range.start && index < range.end);
  };
  
  let match;
  while ((match = tagRegex.exec(html)) !== null) {
    // 处理标签之前的文本
    if (match.index > lastIndex && !isProtected(lastIndex)) {
      const textBefore = html.slice(lastIndex, match.index);
      result += processText(textBefore);
    } else if (match.index > lastIndex) {
      result += html.slice(lastIndex, match.index);
    }
    
    // 保留标签原样
    result += match[0];
    lastIndex = match.index + match[0].length;
  }
  
  // 处理最后的文本
  if (lastIndex < html.length) {
    if (!isProtected(lastIndex)) {
      result += processText(html.slice(lastIndex));
    } else {
      result += html.slice(lastIndex);
    }
  }
  
  return result;
};

export const bionicReadingTransformer: Transformer = {
  name: 'bionicReading',

  transform: async (ctx) => {
    // 检查是否启用仿生阅读
    if (!ctx.viewSettings.bionicReading) {
      return ctx.content;
    }
    
    // 只处理英文内容（通过语言判断）
    const language = ctx.primaryLanguage || '';
    const isEnglishContent = language.startsWith('en') || !language;
    
    if (!isEnglishContent) {
      console.log('[BionicReading] 跳过非英文内容:', language);
      return ctx.content;
    }
    
    console.log('[BionicReading] 正在处理内容...');
    const result = applyBionicReading(ctx.content);
    
    return result;
  },
};
