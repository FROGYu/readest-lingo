
/**
 * 解析后的释义结构
 */
export interface ParsedMeaning {
  pos: string;         // 词性（如 n. v. adj.）
  meanings: string[];  // 独立的中文短语
  tags: string[];      // 领域标签（如 [医] [计]）
}

/**
 * 规范化词性显示
 * j -> adj.  r -> adv.  等
 */
export const normalizePosLabel = (pos: string): string => {
  const map: Record<string, string> = {
    'j.': 'adj.',
    'a.': 'adj.',
    'r.': 'adv.',
  };
  return map[pos] || pos;
};

/**
 * 解析 translation 字段
 */
export const parseTranslation = (translation?: string): ParsedMeaning[] => {
  if (!translation) return [];
  
  const result: ParsedMeaning[] = [];
  const lines = translation.split(/[\n\r]+/).filter(l => l.trim());
  
  lines.forEach(line => {
    let trimmed = line.trim();
    
    // 跳过纯变形说明
    if (/^[a-z]+的(过去式|过去分词|现在分词|复数|比较级|最高级)/.test(trimmed)) {
      return;
    }
    
    // 提取领域标签
    const domainTags: string[] = [];
    trimmed = trimmed.replace(/\[([^\]]+)\]/g, (_, tag) => {
      domainTags.push(tag);
      return '';
    }).trim();
    
    // 匹配词性前缀
    const posMatch = trimmed.match(/^([a-z]+\.)\s*/i);
    let pos = '';
    let rest = trimmed;
    
    if (posMatch && posMatch[1]) {
      pos = normalizePosLabel(posMatch[1]);
      rest = trimmed.slice(posMatch[0].length);
    }
    
    // 按逗号和分号分割
    const rawMeanings = rest.split(/[,，;；]/);
    const meanings: string[] = [];
    
    rawMeanings.forEach(m => {
      let cleaned = m.trim();
      // 移除变形说明括号
      cleaned = cleaned.replace(/\([^)]*的[^)]*\)/g, '');
      cleaned = cleaned.replace(/（[^）]*的[^）]*）/g, '');
      cleaned = cleaned.replace(/\([^)]{10,}\)/g, '');
      cleaned = cleaned.replace(/（[^）]{10,}）/g, '');
      cleaned = cleaned.trim();
      
      if (cleaned.length >= 1 && cleaned.length <= 15) {
        meanings.push(cleaned);
      }
    });
    
    if (meanings.length > 0) {
      const existing = result.find(r => r.pos === pos);
      if (existing) {
        existing.meanings.push(...meanings);
        existing.tags.push(...domainTags.filter(t => !existing.tags.includes(t)));
      } else {
        result.push({ pos, meanings, tags: domainTags });
      }
    }
  });
  
  return result;
};


/**
 * 格式化用于展示的释义（去除词性前缀）
 * e.g. "n. 测试" -> "测试"
 * e.g. "vt. 测试" -> "测试"
 */
export const formatMeaningForDisplay = (meaning: string): string => {
  if (!meaning) return '';
  // 匹配开头的小写字母组合加点和空格 (e.g. "n. ", "vt. ", "adj. ")
  return meaning.replace(/^[a-z]+\.\s*/i, '');
};
