'use client';

import React, { useEffect, useState, useRef, useCallback } from 'react';
import { eventDispatcher } from '@/utils/event';
import { lookupWords } from '@/services/dictionaryService';
import { vocabularyService } from '@/services/vocabularyService';
import type { DictEntry } from '@/services/dictionaryService';
import { CardTheme, getCardTheme, cardThemeList } from './cardThemes';
import { useLibraryStore } from '@/store/libraryStore';
import { parseTranslation } from '@/utils/text';


/**
 * 生词卡片数据
 */
interface WordCardData {
  bookKey: string;
  word: string;
  translation: string;
  clientX: number;
  clientY: number;
  element: HTMLElement;
  isNewWord?: boolean;       // 划词查询的新词
  range?: Range;             // 选区用于 DOM 升级
  selectionIndex?: number;   // 选区索引
}


const parsePosRatio = (pos?: string): { pos: string; ratio: number }[] => {
  if (!pos) return [];
  const result: { pos: string; ratio: number }[] = [];
  const posMap: Record<string, string> = {
    'n': '名词',
    'v': '动词',
    'j': '形容词',
    'r': '副词',
    'p': '介词',
    'c': '连词',
    'u': '感叹词',
    'd': '限定词',
  };
  pos.split('/').forEach(item => {
    const [key, val] = item.split(':');
    if (key && val && posMap[key]) {
      result.push({ pos: posMap[key], ratio: parseInt(val) || 0 });
    }
  });
  // 按比例排序
  result.sort((a, b) => b.ratio - a.ratio);
  return result;
};

/**
 * 解析 exchange 字段
 */
const parseExchange = (exchange?: string): { label: string; value: string }[] => {
  if (!exchange) return [];
  const result: { label: string; value: string }[] = [];
  const map: Record<string, string> = {
    'p': '过去式',
    'd': '过去分词',
    'i': '现在分词',
    '3': '三单',
    's': '复数',
    'r': '比较级',
    't': '最高级',
    '0': '原形',
  };
  exchange.split('/').forEach(item => {
    const colonIndex = item.indexOf(':');
    if (colonIndex > 0) {
      const key = item.slice(0, colonIndex);
      const value = item.slice(colonIndex + 1);
      if (key && value && map[key]) {
        result.push({ label: map[key], value });
      }
    }
  });
  return result;
};



/**
 * 解析 translation 字段
 */
// parseTranslation logic moved to @/utils/text


interface WordCardPopupProps {
  bookKey: string;
  bookTitle?: string;
}

/**
 * WordCardPopup - 生词迷你卡片弹窗
 */
const WordCardPopup: React.FC<WordCardPopupProps> = ({ bookKey, bookTitle }) => {
  // 获取书籍信息
  const book = useLibraryStore(state => state.library.find(b => b.hash === bookKey));
  const sourceTitle = bookTitle || book?.title || 'Unknown Book';

  const [showPopup, setShowPopup] = useState(false);
  const [cardData, setCardData] = useState<WordCardData | null>(null);
  const [dictEntry, setDictEntry] = useState<DictEntry | null>(null);
  const [position, setPosition] = useState({ x: 0, y: 0 });
  const [loading, setLoading] = useState(false);
  const [showMoreMenu, setShowMoreMenu] = useState(false);
  const [menuView, setMenuView] = useState<'main' | 'theme'>('main');  // 二级菜单视图
  const [showEnglishDef, setShowEnglishDef] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [editText, setEditText] = useState('');
  const [selectedMeanings, setSelectedMeanings] = useState<Set<string>>(new Set());
  // Added: Track word status for UI feedback
  const [wordStatus, setWordStatus] = useState<'custom' | 'learning' | 'mastered' | 'unknown'>('unknown');
  
  // 配色方案（从 localStorage 读取初始值）
  const [cardTheme, setCardTheme] = useState<CardTheme>(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('readest_card_theme');
      if (saved && ['obsidian', 'cyber', 'warm'].includes(saved)) {
        return saved as CardTheme;
      }
    }
    return 'obsidian';
  });
  
  const justDeleted = useRef(false);
  const wasMasteredOnOpen = useRef(false); // Phase 60: 追踪卡片打开时是否为 mastered
  const popupRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  // 主题切换时持久化
  useEffect(() => {
    localStorage.setItem('readest_card_theme', cardTheme);
  }, [cardTheme]);

  // 获取当前主题配置
  const theme = getCardTheme(cardTheme);

  // 计算弹窗位置
  const calculatePosition = useCallback((targetX: number, targetY: number) => {
    const isMobile = window.innerWidth < 600; // Mobile breakpoint
    const popupWidth = isMobile ? Math.min(300, window.innerWidth - 32) : 340; // Mobile: smaller width
    const popupHeight = isMobile ? 320 : 350; // Mobile: slightly shorter
    
    const margin = isMobile ? 16 : 20;
    const windowW = window.innerWidth;
    const windowH = window.innerHeight;
    
    let x: number;
    let y = targetY + 10; // Slight gap below word
    
    if (isMobile) {
      // Mobile: center horizontally on screen
      x = (windowW - popupWidth) / 2;
    } else {
      // Desktop: center on target X
      x = targetX - (popupWidth / 2) + 20;
    }
    
    // X axis boundary clipping
    if (x < margin) x = margin;
    if (x + popupWidth > windowW - margin) {
      x = windowW - popupWidth - margin;
    }
    
    // Y axis: ensure popup stays visible
    // Leave space for safe area on mobile
    const topSafeArea = isMobile ? 80 : 40;
    const bottomSafeArea = isMobile ? 60 : 40;
    
    if (y + popupHeight > windowH - bottomSafeArea) {
      // Try to place above the word
      const yAbove = targetY - popupHeight - 20;
      if (yAbove >= topSafeArea) {
        y = yAbove;
      } else {
        // Can't fit above either, just clip to bottom
        y = windowH - popupHeight - bottomSafeArea;
      }
    }
    
    // Don't go above top safe area
    if (y < topSafeArea) {
      y = topSafeArea;
    }
    
    return { x, y };
  }, []);

  // CSS 驱动架构: 不再需要 updateInlineTranslation
  // 所有视觉更新通过 ReaderContent 的样式注入自动处理

  // 保存并关闭
  const saveAndClose = useCallback(async () => {
    // Phase 22 修复: 只有已收藏的词才保存，未收藏的直接关闭
    if (wordStatus === 'unknown') {
      // 未收藏的词，直接关闭，不保存到生词库
      setShowPopup(false);
      setCardData(null);
      setDictEntry(null);
      setShowMoreMenu(false);
      setIsEditing(false);
      wasMasteredOnOpen.current = false; // Phase 60: 重置
      return;
    }

    // 已收藏的词 (learning/mastered)，保存当前状态
    if (cardData && (wordStatus === 'learning' || wordStatus === 'mastered')) {
      const currentMeanings = Array.from(selectedMeanings);
      await vocabularyService.upsertWord(cardData.word, {
        selectedMeanings: currentMeanings,
        status: wordStatus,
        proficiency: 0
      });
      // CSS 驱动架构: upsertWord 会触发 vocabulary-updated 事件
    }
    setShowPopup(false);
    setCardData(null);
    setDictEntry(null);
    setShowMoreMenu(false);
    setIsEditing(false);
    wasMasteredOnOpen.current = false; // Phase 60: 重置
  }, [cardData, selectedMeanings, wordStatus]);

  // 处理生词点击事件
  const handleWordCardPopup = useCallback(async (event: CustomEvent) => {
    const { bookKey: eventBookKey, word, translation, clientX, clientY, element, isNewWord, range, selectionIndex } = event.detail;
    
    if (eventBookKey !== bookKey) return;
    
    console.log('[WordCardPopup] 收到生词点击:', word, isNewWord ? '(划词新词)' : '');
    wasMasteredOnOpen.current = false; // Phase 60: 每次打开新卡片时重置
    
    // 重新计算坐标（使用 DOM 实时位置，避免事件坐标偏移/飞出屏幕问题）
    let finalX = clientX;
    let finalY = clientY;

    try {
        // 使用 ownerDocument 向上查找 iframe，这是处理 iframe 内元素坐标最稳健的方法
        // 只要是同源 (Same Origin)，就能访问 frameElement
        const ownerDoc = element.ownerDocument;
        const win = ownerDoc.defaultView;
        const iframe = win?.frameElement;
        
        if (iframe && element && typeof element.getBoundingClientRect === 'function') {
            const iframeRect = iframe.getBoundingClientRect();
            const elemRect = element.getBoundingClientRect();
            
            // 计算相对于主窗口视口的坐标
            finalX = iframeRect.left + elemRect.left;
            finalY = iframeRect.top + elemRect.bottom; // 显示在单词下方
            
            // 简单防溢出处理 (防止太靠底)
            if (finalY > window.innerHeight - 300) {
                 finalY = iframeRect.top + elemRect.top - 360; // 显示在上方
            }
            
            console.log('[WordCardPopup] 坐标校准成功 (OwnerDocument):', {
                iframeRect: { top: iframeRect.top, left: iframeRect.left },
                elemRect: { top: elemRect.top, height: elemRect.height },
                finalX,
                finalY,
                originalY: clientY
            });
        } else {
             console.warn('[WordCardPopup] 无法获取 frameElement, 将使用原始坐标');
        }
    } catch (e) {
        console.warn('[WordCardPopup] 坐标校准失败，使用原始坐标:', e);
    }
    
    setCardData({ bookKey: eventBookKey, word, translation, clientX: finalX, clientY: finalY, element, isNewWord, range, selectionIndex });
    setPosition(calculatePosition(finalX, finalY));
    setShowPopup(true);
    setLoading(true);
    setDictEntry(null);
    setShowEnglishDef(false);
    setShowMoreMenu(false);
    setIsEditing(false);
    
    try {
      const entries = await lookupWords([word]);
      const entry = entries.get(word.toLowerCase());
      if (entry) {
        // console.log('[WordCardPopup] 完整词典数据:', JSON.stringify(entry, null, 2));
        setDictEntry(entry);
        
        // 自动清理重复例句
        vocabularyService.cleanupContexts(word);

        // 获取单词状态
        const userWord = vocabularyService.getWord(word);
        if (userWord) {
            if (userWord.status === 'mastered') {
                setWordStatus('mastered');
            } else if (userWord.status === 'learning') {
                setWordStatus('learning');
            } else if (userWord.status === 'custom') {
                setWordStatus('custom');
            } else {
                setWordStatus('unknown');
            }
            // 强力同步: 打开卡片时，顺便刷新一下底下的 mark，防止显示过时
            // (Only local update, no broadcast)
            if (typeof window !== 'undefined') {
                 window.dispatchEvent(new CustomEvent('vocabulary-updated', {
                    detail: { word, action: 'update', data: userWord }
                }));
            }
        } else {
            // Phase 25-Fix: 远程删除后，本地也要清空状态
            setWordStatus('unknown');
            setSelectedMeanings(new Set());
        }

        // 优先从用户词库读取 (Single Source of Truth)
        const hasUserWord = !!userWord && userWord.selectedMeanings && userWord.selectedMeanings.length > 0;
        
        // 解析词典释义
        const parsed = parseTranslation(entry.translation);
        
        const restoredSet = new Set<string>();
        justDeleted.current = false; // Reset interaction state

        if (hasUserWord) {
             // Phase 57: mastered 词通过 D 卡片打开时，不恢复选择（胶囊全灰）
             // 这样第一次点击就是"选择"而不是"取消"
             if (userWord!.status === 'mastered' && isNewWord) {
               // Phase 57: mastered D卡片词跳过恢复选择
               wasMasteredOnOpen.current = true; // Phase 60: 记录原始 mastered 状态
             } else {
               // 正常恢复：1. 如果 DB 有记录，直接使用 DB
               userWord!.selectedMeanings.forEach(m => restoredSet.add(m));
             }
        } else {
            // 2. 如果 DB 无记录，尝试从 DOM 读取 (Legacy fallback)
            let currentTrans: string | null = null;
            if (isNewWord) {
               currentTrans = null; // New word, no DOM trans relevant if not in DB
            } else {
               currentTrans = element.getAttribute('data-trans');
            }
            
            // ... (Rest of legacy restoration logic but modified to match fuzzy text)
            // Since we stripped POS in display, we need to match "会议" to "n. 会议"
            if (currentTrans) {
                 const displayMeanings = currentTrans.split(/[,，]/).map(s => s.trim()).filter(Boolean);
                 if (displayMeanings.length > 0) {
                    parsed.forEach(group => {
                        group.meanings.forEach(meaning => {
                            // fullKey: "n. 会议"
                            const fullKey = `${group.pos} ${meaning}`;
                            // Check if display text "会议" matches meaning
                            if (displayMeanings.includes(meaning)) {
                                restoredSet.add(fullKey);
                            }
                        });
                    });
                 }
            }
        
            // Phase 26: 严格手动模式 - 不自动选择任何意思
            // 卡片初始为空，用户必须手动选择
            // (之前的 Fallback 逻辑已删除)
        }
        
        setSelectedMeanings(restoredSet);

        /* Old Logic Commented/Removed */
        // let currentTrans: string | null = null;
        // ...
      }
    } catch (error) {
      console.error('[WordCardPopup] 查询失败:', error);
    } finally {
      setLoading(false);
    }
  }, [bookKey, calculatePosition]);

  // V5: 点击释义胶囊 - 选义即保存
  // unknown → custom, mastered → custom (回退), learning stays learning
  const toggleMeaning = async (key: string) => {
    justDeleted.current = false;
    const newSet = new Set(selectedMeanings);
    if (newSet.has(key)) {
      newSet.delete(key);
    } else {
      newSet.add(key);
    }
    setSelectedMeanings(newSet);
    
    if (cardData) {
      const meanings = Array.from(newSet).filter((m): m is string => !!m);
      // 计算显示文本（去除词性前缀）
      const displayText = meanings.map(m => m.replace(/^[a-z]+\.\s*/, '')).join('，');
      
      // Phase 32: 改进 D 键词标记逻辑 - 使用文本替换而非 surroundContents
      // surroundContents 会因为选区不完整而只包裹部分单词
      let targetElement = cardData.element;
      
      
      if (cardData.isNewWord && !cardData.element.classList.contains('rw')) {
        const doc = cardData.element.ownerDocument || document;
        const word = cardData.word;
        const lowerWord = word.toLowerCase();
        
        
        
        // 方案 1: 尝试查找是否已有该词的 mark
        const existingMark = doc.querySelector(`mark.rw[data-w="${lowerWord}"]`) as HTMLElement;
        
        if (existingMark) {
          // Phase 50: 找到已存在的 mark（可能是 mastered 状态）
          targetElement = existingMark;
          targetElement.setAttribute('data-trans', displayText);
          // 移除 mastered class（如果有），确保显示翻译
          if (targetElement.classList.contains('mastered')) {
            targetElement.classList.remove('mastered');
          }
          setCardData({ ...cardData, element: existingMark, isNewWord: false });
        } else {
          // 方案 2: 文本替换 - 在包含选中文本的父元素中查找并包裹单词
          // Phase 45: 使用 startContainer 的直接父元素，而非 commonAncestorContainer
          // commonAncestorContainer 可能返回更高层级的父元素（如章节标题容器）
          const startNode = cardData.range?.startContainer;
          let parentEl: HTMLElement | null = null;
          
          if (startNode) {
            // 如果 startContainer 是文本节点，使用其 parentElement
            if (startNode.nodeType === Node.TEXT_NODE) {
              parentEl = startNode.parentElement;
            } else if (startNode.nodeType === Node.ELEMENT_NODE) {
              parentEl = startNode as HTMLElement;
            }
          }
          // 兜底：使用 cardData.element
          if (!parentEl) {
            parentEl = cardData.element;
          }
          
          // Phase 46: 向上遍历 DOM 直到找到包含完整单词的父元素
          // 这处理 Bionic Reading 将单词拆分的情况，如 <b class="bionic">sma</b>ller
          let searchEl: HTMLElement | null = parentEl;
          const wordLower = word.toLowerCase();
          while (searchEl && searchEl.tagName !== 'BODY') {
            const text = searchEl.textContent?.toLowerCase() || '';
            // 使用正则检查是否包含完整单词（带边界）
            const wordBoundaryRegex = new RegExp(`\\b${wordLower}\\b`);
            if (wordBoundaryRegex.test(text)) {
              parentEl = searchEl;
              break;
            }
            searchEl = searchEl.parentElement;
          }
          
          
          // Phase 48: 使用 extractContents + insertNode 处理跨元素边界的选区
          // surroundContents 无法处理跨越 Bionic <b> 标签边界的情况
          const range = cardData.range;
          if (range) {
            try {
              // 检查是否已有 mark（避免重复包裹）
              const doc = cardData.element.ownerDocument || document;
              const existingMark2 = doc.querySelector(`mark.rw[data-w="${lowerWord}"]`);
              
              if (!existingMark2) {
                // 创建 mark 元素
                const mark = doc.createElement('mark');
                mark.className = 'rw';
                mark.setAttribute('data-w', lowerWord);
                mark.setAttribute('data-trans', displayText);
                
                // Phase 48: extractContents 提取选区内容（包括嵌套元素），
                // 然后将其作为 mark 的子节点，再插入回原位置
                const fragment = range.extractContents();
                mark.appendChild(fragment);
                range.insertNode(mark);
                
                targetElement = mark;
                setCardData({ ...cardData, element: mark, isNewWord: false });
              } else {
                targetElement = existingMark2 as HTMLElement;
                targetElement.setAttribute('data-trans', displayText);
              }
            } catch {
              // 静默处理异常
              // 兜底：直接更新 data-trans 属性（如果元素存在）
              if (cardData.element) {
                cardData.element.setAttribute('data-trans', displayText);
              }
            }
          } else {
          }
        }
      } else {
        // 非 D 键词或已经标记过的词：直接更新属性
        targetElement.setAttribute('data-trans', displayText);
        // Phase 54: 如果是 mastered 词且有新选择，移除 mastered class 使翻译显示
        if (targetElement.classList.contains('mastered') && displayText) {
          targetElement.classList.remove('mastered');
        }
      }
      
      // V5 状态转换:
      // - unknown → custom (选义即笔记)
      // - mastered → custom (忘词回退)
      // - learning stays learning
      // - custom stays custom
      let newStatus = wordStatus;
      if (wordStatus === 'unknown' || wordStatus === 'mastered') {
        newStatus = 'custom';
        setWordStatus('custom');
        // 移除 mastered class (如有)
        targetElement.classList.remove('mastered');
      }
      
      // 保存到数据库 (newStatus 此时一定是 custom/learning/mastered 之一)
      // Phase 49B: 如果是 custom 状态且没有选择释义，则删除词汇
      // Phase 56/58: 判断是否保留 mark
      // - 如果是 mastered 词取消选择：保留 mark（用户可能再次选择）
      // - 如果是 D 键词（custom/unknown）取消选择：移除 mark
      if (meanings.length === 0 && (newStatus === 'custom' || wordStatus === 'custom')) {
        // Phase 60: 用 wasMasteredOnOpen ref 判断，而不是当前 wordStatus
        // 因为 wordStatus 可能在用户选择释义后从 mastered 变为 custom
        const shouldPreserveMark = wasMasteredOnOpen.current;
        
        // 从 DB 删除
        await vocabularyService.deleteWord(cardData.word);
        
        if (!shouldPreserveMark) {
          // D 键词（非 mastered）：移除 DOM 中的 mark
          const doc = cardData.element.ownerDocument || document;
          const mark = doc.querySelector(`mark.rw[data-w="${cardData.word.toLowerCase()}"]`);
          if (mark && mark.parentNode) {
            while (mark.firstChild) {
              mark.parentNode.insertBefore(mark.firstChild, mark);
            }
            mark.parentNode.removeChild(mark);
          }
        } else {
          // mastered 词：保留 mark
        }
        
        // 重置状态
        setWordStatus('unknown');
      } else if (meanings.length > 0) {
        // 有释义才保存
        await vocabularyService.upsertWord(cardData.word, {
          status: newStatus as 'custom' | 'learning' | 'mastered',
          selectedMeanings: meanings
        });
      }
      
      // Phase 35: 立即触发 CSS 重新注入（不用 setTimeout，因为已 await DB）
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('vocabulary-updated', {
          detail: { word: cardData.word, action: 'update' }
        }));
      }
      
      // Phase 43: 直接在 mark 所在文档注入 CSS
      // 使用 targetElement（同步更新）而不是 cardData.element（React 异步状态）
      try {
        const baseDoc = targetElement.ownerDocument || document;
        const actualMark = baseDoc.querySelector(`mark.rw[data-w="${cardData.word.toLowerCase()}"]`) as HTMLElement;
        const doc = actualMark?.ownerDocument || baseDoc;
        
        if (doc) {
          const { generateFullStylesheet } = await import('@/services/styleGenerator');
          const words = await vocabularyService.getAllWords();
          const css = generateFullStylesheet(words);
          
          let styleEl = doc.getElementById('readest-vocab-style') as HTMLStyleElement;
          if (!styleEl) {
            styleEl = doc.createElement('style');
            styleEl.id = 'readest-vocab-style';
            doc.head.appendChild(styleEl);
          }
          styleEl.textContent = css;
        }
      } catch {
        // 静默处理 CSS 注入异常
      }
    }
  };

  // Phase 26: 熟知 Soft Toggle - mastered ↔ custom (保留选择)
  const handleMarkKnown = async () => {
    if (cardData) {
      if (wordStatus === 'mastered') {
        // Toggle OFF: 恢复为 custom，恢复行内显示
        const meanings = Array.from(selectedMeanings).filter((m): m is string => !!m);
        // Phase 59: 如果 selectedMeanings 为空，从 DB 获取
        let finalMeanings = meanings;
        if (finalMeanings.length === 0) {
          const dbWord = vocabularyService.getWord(cardData.word);
          if (dbWord?.selectedMeanings && dbWord.selectedMeanings.length > 0) {
            finalMeanings = dbWord.selectedMeanings;
            setSelectedMeanings(new Set(finalMeanings));
          }
        }
        const displayText = finalMeanings.map(m => m.replace(/^[a-z]+\.\s*/, '')).join('，');
        
        // Phase 30: 更新数据库（会触发 CSS 重新注入）
        await vocabularyService.upsertWord(cardData.word, { 
          status: 'custom',
          selectedMeanings: finalMeanings 
        });
        setWordStatus('custom');
        
        // Phase 30: 查找 DOM 中实际的 mark 元素并更新
        // 刷新后 cardData.element 可能不是正确的 mark
        const doc = cardData.element.ownerDocument || document;
        const actualMark = doc.querySelector(`mark.rw[data-w="${cardData.word.toLowerCase()}"]`) as HTMLElement;
        
        if (actualMark) {
          actualMark.setAttribute('data-trans', displayText);
          actualMark.classList.remove('mastered');
        } else {
          cardData.element.setAttribute('data-trans', displayText);
          cardData.element.classList.remove('mastered');
        }
        
        // Phase 35: 立即触发 CSS 重新注入（已 await DB 更新）
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('vocabulary-updated', {
            detail: { word: cardData.word, action: 'update' }
          }));
        }
        
        // Phase 37: 直接在 mark 所在文档注入 CSS
        try {
          const { generateFullStylesheet } = await import('@/services/styleGenerator');
          const words = await vocabularyService.getAllWords();
          const css = generateFullStylesheet(words);
          
          let styleEl = doc.getElementById('readest-vocab-style') as HTMLStyleElement;
          if (!styleEl) {
            styleEl = doc.createElement('style');
            styleEl.id = 'readest-vocab-style';
            doc.head.appendChild(styleEl);
          }
          styleEl.textContent = css;
        } catch {
          // 静默处理
        }
      } else {
        // Toggle ON: 标记为熟知
        let meanings = Array.from(selectedMeanings).filter((m): m is string => !!m);
        
        // Phase 29: 如果没有选择任何释义，尝试从当前显示的翻译中解析
        // 这确保取消熟知后能恢复原有翻译
        if (meanings.length === 0) {
          const currentTrans = cardData.element.getAttribute('data-trans');
          if (currentTrans && currentTrans.trim()) {
            // 从当前翻译反推释义（简单处理，不带词性）
            meanings = currentTrans.split(/[,，]/).map(s => s.trim()).filter(Boolean);
          }
        }
        
        // Phase 40: 使用 await 确保 DB 更新完成
        await vocabularyService.upsertWord(cardData.word, { 
          status: 'mastered',
          selectedMeanings: meanings 
        });
        setWordStatus('mastered');
        
        // Phase 40: 查找实际 mark 元素并更新
        const doc = cardData.element.ownerDocument || document;
        const actualMark = doc.querySelector(`mark.rw[data-w="${cardData.word.toLowerCase()}"]`) as HTMLElement;
        const targetMark = actualMark || cardData.element;
        
        // 清除行内翻译（熟知 = 不显示）
        targetMark.setAttribute('data-trans', '');
        targetMark.classList.add('mastered');
        console.log('[Phase61] 标记熟知 DOM 更新:', {
          foundActualMark: !!actualMark,
          targetMark: targetMark.outerHTML.substring(0, 100)
        });
        
        // Phase 40: 直接注入 CSS
        try {
          const { generateFullStylesheet } = await import('@/services/styleGenerator');
          const words = await vocabularyService.getAllWords();
          const css = generateFullStylesheet(words);
          
          let styleEl = doc.getElementById('readest-vocab-style') as HTMLStyleElement;
          if (!styleEl) {
            styleEl = doc.createElement('style');
            styleEl.id = 'readest-vocab-style';
            doc.head.appendChild(styleEl);
          }
          styleEl.textContent = css;
        } catch {
          // 静默处理
        }
      }
    }
  };

  // Phase 26: 红心 Soft Toggle - learning ↔ custom (保留选择)
  const handleAddToVocab = async () => {
    if (cardData) {
      if (wordStatus === 'learning') {
         // Toggle OFF: 降级为 custom，保留选择和行内显示
         const meanings = Array.from(selectedMeanings).filter((m): m is string => !!m);

         await vocabularyService.upsertWord(cardData.word, { 
            status: 'custom',
            selectedMeanings: meanings 
         });
         
         setWordStatus('custom');
         // 行内保持显示（不改变）
      } else {
         // Toggle ON: 升级为 learning
         console.log('[Phase26] 收藏，升级为 learning:', cardData.word);
         justDeleted.current = false;
         const meanings = Array.from(selectedMeanings);
         // Phase 63: 严格手动模式 - 不自动选择释义
         
         await vocabularyService.upsertWord(cardData.word, { 
            status: 'learning',
            selectedMeanings: meanings 
         });
         
         setWordStatus('learning');

         // 提取并保存上下文
         try {
            const context = getSentenceContext(cardData.element, cardData.word);
            if (context) {
               await vocabularyService.addContext(
                 cardData.word,
                 cardData.bookKey,
                 context.sentence,
                 { start: 0, end: 0 },
                 sourceTitle,
                 undefined
               );
            }
         } catch (e) {
            console.error('[WordCardPopup] 上下文提取失败:', e);
         }
      }
    }
  };


  const handleAIAnalysis = () => {
    if (cardData) {
      console.log('[WordCardPopup] AI 解析:', cardData.word);
    }
  };

  // 编辑词义
  const startEditing = () => {
    const currentText = Array.from(selectedMeanings).join('，');
    setEditText(currentText || dictEntry?.translation?.split(/[,，;；\n]/)[0] || '');
    setIsEditing(true);
    setShowMoreMenu(false);
  };

  const saveEdit = () => {
    if (cardData && editText.trim()) {
      const newText = editText.trim();
      
      // CSS 驱动架构: 只更新 DB，样式注入会自动处理显示
      const newMeanings = [newText];
      vocabularyService.updateSelectedMeanings(cardData.word, newMeanings);
      
      // 更新状态
      setSelectedMeanings(new Set(newMeanings));
      
      // 关闭弹窗
      setShowPopup(false);
      setCardData(null);
      setDictEntry(null);
      setShowMoreMenu(false);
      setIsEditing(false);
    }
  };

  // 点击外部保存并关闭
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      
      // 🔥 关键修复：如果点击的元素已经不在文档里了（说明它触发了重渲染并被销毁），视为有效内部点击，不关闭
      if (!document.contains(target)) return;
      
      // 检查是否点击在弹窗外部
      if (popupRef.current && !popupRef.current.contains(target)) {
        saveAndClose();
      }
    };
    
    if (showPopup) {
      setTimeout(() => document.addEventListener('click', handleClickOutside), 100);
    }
    return () => document.removeEventListener('click', handleClickOutside);
  }, [showPopup, saveAndClose]);

  useEffect(() => {
    eventDispatcher.on('word-card-popup', handleWordCardPopup);
    return () => eventDispatcher.off('word-card-popup', handleWordCardPopup);
  }, [handleWordCardPopup]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') saveAndClose();
    };
    if (showPopup) document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [showPopup, saveAndClose]);

  if (!showPopup || !cardData) return null;

  const phonetic = dictEntry?.phonetic ? `/${dictEntry.phonetic}/` : '';
  const definition = dictEntry?.definition || '';
  const exchangeData = parseExchange(dictEntry?.exchange);
  const parsedMeanings = parseTranslation(dictEntry?.translation || cardData.translation);
  const posRatioData = parsePosRatio(dictEntry?.pos);
  
  const formatTag = (tag?: string) => {
    if (!tag) return [];
    const tagMap: Record<string, string> = {
      'zk': '中考', 'gk': '高考', 'cet4': '四级', 'cet6': '六级',
      'ky': '考研', 'toefl': '托福', 'ielts': '雅思', 'gre': 'GRE',
    };
    return tag.split(/\s+/).map(t => tagMap[t.trim()]).filter(Boolean);
  };
  
  const levelTags = formatTag(dictEntry?.tag);

  const getSelectedText = () => {
    return Array.from(selectedMeanings).join('，');
  };

  const parseDefinition = (def: string) => {
    return def.split('\n').map(line => {
      return line.replace(/^[a-z]\s+/, '').trim();
    }).filter(Boolean).slice(0, 4);
  };



  return (
    // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
    <div
      ref={popupRef}
      className="fixed z-[9999]"
      style={{ 
        left: position.x, 
        top: position.y,
        animation: 'popIn 0.15s ease-out',
      }}
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => { if (e.key === 'Escape') saveAndClose(); }}
      role="dialog"
      aria-modal="true"
    >
      <style>{`
        @keyframes popIn {
          from { opacity: 0; transform: scale(0.95) translateY(-4px); }
          to { opacity: 1; transform: scale(1) translateY(0); }
        }
      `}</style>
      
      <div className="flex">
        {/* 主卡片区域 */}
        {/* eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions */}
        <div 
          className="rounded-2xl w-[300px] sm:w-[340px] max-w-[calc(100vw-32px)]"
          style={{ 
            background: theme.cardBg, 
            border: theme.cardBorder,
            boxShadow: theme.cardShadow,
            backdropFilter: theme.backdropBlur,
          }}
          onClick={() => { if (showMoreMenu) { setShowMoreMenu(false); setMenuView('main'); } }}
        >
          {/* 头部：渐变背景 */}
          <div 
            className="px-4 py-2.5"
            style={{ background: theme.headerGradient }}
          >
            <div className="flex items-start justify-between">
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="text-lg font-bold tracking-tight" style={{ color: theme.headerText }}>{cardData.word}</h3>
                  {levelTags.map((tag, i) => (
                    <span 
                      key={i} 
                      className="backdrop-blur-sm px-1.5 py-0.5 rounded-full text-[10px] font-medium"
                      style={{ background: 'rgba(255,255,255,0.2)', color: theme.headerText }}
                    >
                      {tag}
                    </span>
                  ))}
                </div>
                {phonetic && (
                  <div className="text-xs text-white/70 mt-0.5 font-mono">{phonetic}</div>
                )}
              </div>
              <div className="flex items-center gap-0.5 -mr-1">
                <button
                  className="w-7 h-7 flex items-center justify-center rounded-full text-white/80 hover:text-white hover:bg-white/15 transition-all"
                  onClick={handleAIAnalysis}
                  title="AI 解析"
                >
                  <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24">
                    <path d="M19.5 12c0-1.232-.046-2.453-.138-3.662a4.006 4.006 0 00-3.7-3.7 48.678 48.678 0 00-7.324 0 4.006 4.006 0 00-3.7 3.7c-.017.22-.032.441-.046.662M19.5 12l3-3m-3 3l-3-3m-12 3c0 1.232.046 2.453.138 3.662a4.006 4.006 0 003.7 3.7 48.656 48.656 0 007.324 0 4.006 4.006 0 003.7-3.7c.017-.22.032-.441.046-.662M4.5 12l3 3m-3-3l-3 3"/>
                  </svg>
                </button>
                <div className="relative" ref={menuRef}>
                  <button
                    className="w-7 h-7 flex items-center justify-center rounded-full text-white/80 hover:text-white hover:bg-white/15 transition-all"
                    onClick={() => { 
                      if (menuView === 'theme') {
                        // 二级菜单时，返回一级菜单
                        setMenuView('main');
                      } else if (showMoreMenu) {
                        // 一级菜单显示时，关闭菜单
                        setShowMoreMenu(false);
                      } else {
                        // 菜单关闭时，打开菜单
                        setShowMoreMenu(true);
                      }
                    }}
                    title="更多"
                  >
                    <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24">
                      <circle cx="12" cy="6" r="1.5"/>
                      <circle cx="12" cy="12" r="1.5"/>
                      <circle cx="12" cy="18" r="1.5"/>
                    </svg>
                  </button>
                  {showMoreMenu && (
                    <div 
                      className="absolute right-0 top-full mt-1 rounded-xl shadow-2xl py-1 min-w-[160px] max-h-[280px] overflow-y-auto"
                      style={{ 
                        background: theme.cardBg, 
                        border: theme.cardBorder,
                        color: theme.textPrimary,
                        zIndex: 9999,
                        boxShadow: theme.cardShadow
                      }}
                    >
                      {/* 视图 A: 主菜单 */}
                      {menuView === 'main' && (
                        <>
                          {/* 功能区 */}
                          <button
                            className="w-full px-3 py-2 text-left text-sm flex items-center justify-between transition-colors"
                            onMouseEnter={(e) => e.currentTarget.style.background = theme.buttonHoverBg}
                            onMouseLeave={(e) => e.currentTarget.style.background = 'transparent'}
                            onClick={(e) => { e.stopPropagation(); setShowEnglishDef(!showEnglishDef); }}
                          >
                            <span className="flex items-center gap-2">
                              📚 英文释义
                            </span>
                            <span 
                              className="w-4 h-4 rounded flex items-center justify-center text-xs"
                              style={{ 
                                background: showEnglishDef ? theme.accentColor : theme.tagBg,
                                color: showEnglishDef ? '#fff' : theme.textMuted
                              }}
                            >
                              {showEnglishDef ? '✓' : ''}
                            </span>
                          </button>
                          
                          <button
                            className="w-full px-3 py-2 text-left text-sm flex items-center gap-2 transition-colors"
                            onMouseEnter={(e) => e.currentTarget.style.background = theme.buttonHoverBg}
                            onMouseLeave={(e) => e.currentTarget.style.background = 'transparent'}
                            onClick={(e) => { e.stopPropagation(); startEditing(); setShowMoreMenu(false); }}
                          >
                            ✏️ 编辑词义
                          </button>
                          
                          <button
                            className="w-full px-3 py-2 text-left text-sm flex items-center gap-2 transition-colors opacity-50"
                            disabled
                          >
                            📝 添加笔记
                            <span className="text-[10px] ml-auto" style={{ color: theme.textMuted }}>即将推出</span>
                          </button>
                          
                          {/* 分割线 */}
                          <div className="my-1" style={{ borderTop: `1px solid ${theme.accentLight}` }}></div>
                          
                          {/* 配色入口 */}
                          <button
                            className="w-full px-3 py-2 text-left text-sm flex items-center justify-between transition-colors"
                            onMouseEnter={(e) => e.currentTarget.style.background = theme.buttonHoverBg}
                            onMouseLeave={(e) => e.currentTarget.style.background = 'transparent'}
                            onClick={(e) => { e.stopPropagation(); setMenuView('theme'); }}
                          >
                            <span className="flex items-center gap-2">
                              🎨 配色方案
                            </span>
                            <svg className="w-4 h-4" style={{ color: theme.textMuted }} fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" d="M8.25 4.5l7.5 7.5-7.5 7.5"/>
                            </svg>
                          </button>
                        </>
                      )}
                      
                      {/* 视图 B: 配色子菜单 */}
                      {menuView === 'theme' && (
                        <>
                          {/* 返回按钮 */}
                          <button
                            className="w-full px-3 py-2 text-left text-xs flex items-center gap-1 transition-colors"
                            style={{ color: theme.textMuted }}
                            onMouseEnter={(e) => e.currentTarget.style.background = theme.buttonHoverBg}
                            onMouseLeave={(e) => e.currentTarget.style.background = 'transparent'}
                            onClick={(e) => { e.stopPropagation(); setMenuView('main'); }}
                          >
                            <svg className="w-3 h-3" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 19.5L8.25 12l7.5-7.5"/>
                            </svg>
                            返回
                          </button>
                          
                          <div className="my-1" style={{ borderTop: `1px solid ${theme.accentLight}` }}></div>
                          
                          {/* 主题列表 */}
                          {cardThemeList.map((t) => (
                            <button
                              key={t.name}
                              className="w-full px-3 py-2 text-left text-sm flex items-center gap-2 transition-colors"
                              onMouseEnter={(e) => e.currentTarget.style.background = theme.buttonHoverBg}
                              onMouseLeave={(e) => e.currentTarget.style.background = 'transparent'}
                              onClick={(e) => { e.stopPropagation(); setCardTheme(t.name as CardTheme); }}
                            >
                              <span 
                                className="w-4 h-4 rounded-full flex-shrink-0"
                                style={{ 
                                  background: t.headerGradient,
                                  boxShadow: cardTheme === t.name ? `0 0 0 2px ${theme.accentColor}` : 'none'
                                }}
                              />
                              <span 
                                className="flex-1"
                                style={{ color: cardTheme === t.name ? theme.accentText : theme.textSecondary }}
                              >
                                {t.label}
                              </span>
                              {cardTheme === t.name && (
                                <svg className="w-4 h-4" style={{ color: theme.accentColor }} fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
                                  <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 12.75l6 6 9-13.5"/>
                                </svg>
                              )}
                            </button>
                          ))}
                        </>
                      )}
                    </div>
                  )}
                </div>
                <button
                  className="w-7 h-7 flex items-center justify-center rounded-full text-white/80 hover:text-white hover:bg-white/15 transition-all"
                  onClick={saveAndClose}
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12"/>
                  </svg>
                </button>
              </div>
            </div>
          </div>
          
          {/* 内容区 */}
          <div className="p-3 max-h-[260px] overflow-y-auto" style={{ background: theme.contentBg }}>
            {loading ? (
              <div className="flex items-center justify-center py-4">
                <span className="loading loading-spinner loading-sm" style={{ color: theme.accentColor }}></span>
              </div>
            ) : isEditing ? (
              <div className="space-y-2">
                <input
                  type="text"
                  className="w-full rounded-lg px-3 py-1.5 text-sm outline-none"
                  style={{ 
                    background: theme.tagBg, 
                    color: theme.textPrimary,
                    border: `1px solid ${theme.accentLight}`
                  }}
                  value={editText}
                  onChange={(e) => setEditText(e.target.value)}
                  placeholder="自定义释义..."
                  // eslint-disable-next-line jsx-a11y/no-autofocus
                  autoFocus
                />
                <div className="flex gap-2">
                  <button 
                    className="flex-1 rounded-lg py-1 text-xs font-medium transition-colors"
                    style={{ background: theme.accentColor, color: '#fff' }}
                    onClick={saveEdit}
                  >保存</button>
                  <button 
                    className="flex-1 rounded-lg py-1 text-xs transition-colors"
                    style={{ background: theme.tagBg, color: theme.textSecondary }}
                    onClick={() => setIsEditing(false)}
                  >取消</button>
                </div>
              </div>
            ) : (
              <>
                {/* 词性比例 */}
                {posRatioData.length > 1 && (
                  <div className="flex items-center gap-1.5 mb-2 text-[11px]" style={{ color: theme.textMuted }}>
                    {posRatioData.map((p, i) => (
                      <span key={i} className="flex items-center">
                        <span style={{ color: theme.textSecondary }}>{p.pos}</span>
                        <span className="ml-0.5" style={{ color: theme.accentText }}>{p.ratio}%</span>
                        {i < posRatioData.length - 1 && <span className="mx-1" style={{ color: theme.textMuted }}>·</span>}
                      </span>
                    ))}
                  </div>
                )}
                
                {/* 释义区 */}
                <div className="space-y-1.5">
                  {parsedMeanings.map((group, gi) => (
                    <div key={gi} className="flex items-start gap-2">
                      {group.pos && (
                        <span 
                          className="font-semibold text-xs min-w-[32px] pt-0.5 flex-shrink-0"
                          style={{ color: theme.accentText }}
                        >
                          {group.pos}
                        </span>
                      )}
                      <div className="flex flex-wrap gap-1 flex-1">
                        {group.meanings.map((meaning, mi) => {
                          const key = `${group.pos} ${meaning}`;
                          // Phase 25-Fix: 熟知状态下强制显示灰色
                          const isSelected = wordStatus !== 'mastered' && selectedMeanings.has(key);
                          return (
                            <button
                              key={mi}
                              type="button"
                              className="px-2 py-0.5 rounded-full cursor-pointer text-xs transition-all duration-100 border-none"
                              style={{ 
                                background: isSelected ? theme.tagBgSelected : theme.tagBg,
                                color: isSelected ? theme.tagTextSelected : theme.tagText,
                                boxShadow: isSelected ? (theme.glowEffect || 'none') : 'none'
                              }}
                              onClick={() => toggleMeaning(key)}
                            >
                              {meaning}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
                
                {/* 词形变化 */}
                {exchangeData.length > 0 && (
                  <div className="mt-2.5 pt-2" style={{ borderTop: `1px solid ${theme.accentLight}` }}>
                    <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-[11px]">
                      {exchangeData.map(({ label, value }, i) => (
                        <span key={i} style={{ color: theme.textSecondary }}>
                          <span style={{ opacity: 0.7 }}>{label}</span>{' '}
                          <span className="font-medium" style={{ color: theme.accentText }}>{value}</span>
                        </span>
                      ))}
                    </div>
                  </div>
                )}
                
                {/* 英文释义 */}
                {showEnglishDef && definition && (
                  <div className="mt-2.5 pt-2" style={{ borderTop: `1px solid ${theme.accentLight}` }}>
                    <div className="text-[10px] mb-1" style={{ color: theme.textMuted }}>DEFINITION</div>
                    <div className="text-xs leading-relaxed space-y-0.5" style={{ color: theme.textSecondary }}>
                      {parseDefinition(definition).map((d, i) => (
                        <div key={i} className="flex">
                          <span className="mr-1.5" style={{ color: theme.accentText }}>•</span>
                          <span>{d}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}

            {/* Custom/Extra Meanings Section */}
            {(() => {
                const dictMeanings = new Set<string>();
                if (dictEntry?.translation) {
                   parseTranslation(dictEntry.translation).forEach(g => {
                       g.meanings.forEach(m => dictMeanings.add(m));
                       // Also add full key construction just in case: "pos meaning"
                       g.meanings.forEach(m => dictMeanings.add(`${g.pos} ${m}`));
                   });
                }
                
                // Find selected meanings that are NOT in the displayed list
                const extraMeanings = Array.from(selectedMeanings).filter(m => {
                    // m is "pos meaning" or just "meaning" (if legacy)
                    // We normalized to "pos meaning"
                    // Check if *meaning part* is in dictMeanings?
                    // Actually, exact match check against "pos meaning" is safer if we constructed dictMeanings with pos.
                    // But simplified check:
                    return !dictMeanings.has(m);
                });

                if (extraMeanings.length > 0) {
                    return (
                        <div className="mb-2">
                             <div className="text-[10px] uppercase font-bold mb-1 opacity-50 pl-1">
                               User / Custom
                             </div>
                             <div className="flex flex-wrap gap-1.5">
                                 {extraMeanings.map(key => (
                                     <button
                                         key={key}
                                         className={`
                                            px-2 py-1 rounded-[6px] text-xs transition-all border
                                            ${(wordStatus !== 'mastered' && selectedMeanings.has(key))
                                                ? `bg-[${theme.accentColor}] text-white border-transparent`
                                                : `bg-transparent hover:bg-[${theme.accentColor}]/10`
                                            }
                                         `}
                                         style={{
                                             // Phase 25-Fix: 熟知状态下强制显示灰色
                                             backgroundColor: (wordStatus !== 'mastered' && selectedMeanings.has(key)) ? theme.accentColor : 'transparent',
                                             color: (wordStatus !== 'mastered' && selectedMeanings.has(key)) ? '#fff' : theme.textPrimary,
                                             borderColor: (wordStatus !== 'mastered' && selectedMeanings.has(key)) ? 'transparent' : theme.cardBorder
                                         }}
                                         onClick={() => toggleMeaning(key)}
                                     >
                                         {key}
                                     </button>
                                 ))}
                             </div>
                        </div>
                    );
                }
                return null;
            })()}
            
          </div>
          
          {/* 底部预览 */}
          {!isEditing && selectedMeanings.size > 0 && (
            <div 
              className="px-3 pb-2 text-[11px] truncate pt-2"
              style={{ 
                borderTop: `1px solid ${theme.accentLight}`,
                color: theme.textMuted 
              }}
            >
              <span style={{ color: theme.accentText }}>→</span> {getSelectedText()}
            </div>
          )}
        </div>
        
        {/* 右侧操作栏 */}
        {!isEditing && (
          <div className="flex flex-col gap-1.5 ml-2">
            <button
              className="w-10 h-10 flex flex-col items-center justify-center rounded-xl transition-all group"
              style={{ 
                background: theme.cardBg, 
                border: theme.cardBorder,
                boxShadow: theme.cardShadow 
              }}
              onClick={handleAddToVocab}
              title="收藏到生词本"
            >
              <svg 
                className={`w-5 h-5 group-hover:scale-110 transition-transform ${wordStatus === 'learning' ? 'text-green-500' : ''}`}
                style={{ color: wordStatus === 'learning' ? undefined : theme.accentColor }} 
                fill={wordStatus === 'learning' ? 'currentColor' : 'none'}
                stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"
              >
                <path strokeLinecap="round" strokeLinejoin="round" d="M17.593 3.322c1.1.128 1.907 1.077 1.907 2.185V21L12 17.25 4.5 21V5.507c0-1.108.806-2.057 1.907-2.185a48.507 48.507 0 0111.186 0z"/>
              </svg>
            </button>
            <button
              className="w-10 h-10 flex flex-col items-center justify-center rounded-xl transition-all group"
              style={{ 
                background: theme.cardBg, 
                border: theme.cardBorder,
                boxShadow: theme.cardShadow 
              }}
              onClick={handleMarkKnown}
              title="我认识这个词"
            >
              <svg 
                className={`w-5 h-5 group-hover:scale-110 transition-transform ${wordStatus === 'mastered' ? 'text-green-500' : 'text-gray-400'}`} 
                fill={wordStatus === 'mastered' ? 'currentColor' : 'none'}
                stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24"
              >
                <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 12.75l6 6 9-13.5"/>
              </svg>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

export default WordCardPopup;

/**
 * 从元素所在的上下文提取句子
 * @param element 触发元素
 * @param word 目标单词（可选，用于精确匹配句子）
 */
const getSentenceContext = (element: HTMLElement | null, word?: string): { sentence: string } | null => {
  if (!element) return null;

  try {
    let block = element.parentElement;
    let depth = 0;
    // 向上查找块级容器
    while (block && block.parentElement && depth < 5) {
        const style = window.getComputedStyle(block);
        if (style.display === 'block' || style.display === 'flex' || style.display === 'grid' || style.display === 'list-item') {
           if (!['SPAN', 'MARK', 'A', 'B', 'I', 'STRONG', 'EM', 'RT', 'RP'].includes(block.tagName)) {
               break;
           }
        }
        block = block.parentElement;
        depth++;
    }
    
    if (block && block.textContent) {
        const rawText = block.textContent.replace(/\s+/g, ' ').trim();
        const sentences = rawText.match(/[^.!?。！？]+[.!?。！？]+|[^.!?。！？]+$/g) || [rawText];
        
        // 优先使用传入的 word 参数，否则用 element.textContent
        const targetText = word || element.textContent?.trim() || '';
        if (!targetText) return { sentence: rawText.substring(0, 200) };

        const matchIndex = sentences.findIndex(s => 
          s.toLowerCase().includes(targetText.toLowerCase())
        );
        if (matchIndex !== -1) {
            // 前一句 + 当前句 + 后一句
            const prev = sentences[matchIndex - 1] || '';
            const curr = sentences[matchIndex];
            const next = sentences[matchIndex + 1] || '';
            return {
                sentence: (prev + curr + next).trim()
            };
        }
        
        // Fallback
        return { sentence: rawText.substring(0, 500) };
    }
  } catch (e) {
      console.warn('Context extraction failed', e);
  }
  return null;
};
