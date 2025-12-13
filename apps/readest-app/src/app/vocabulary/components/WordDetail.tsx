import React, { useState, useEffect, useMemo } from 'react';
import { PiCheckCircle, PiTrash, PiPencilSimple, PiCheck, PiPlus } from 'react-icons/pi';
import { UserWord, vocabularyService, WordStatus } from '@/services/vocabularyService';
import { DictEntry, lookupWords } from '@/services/dictionaryService';
import { useTranslation } from '@/hooks/useTranslation';
import { useLibraryStore } from '@/store/libraryStore';
import { parseTranslation } from '@/utils/text';

interface WordDetailProps {
  word: UserWord | null;
  onClose?: () => void;
  onUpdate?: (word: UserWord | string, action: 'update' | 'delete') => void;
  onRefresh?: () => void;
}

const normalizePosLabel = (pos: string): string => {
    const map: Record<string, string> = {
      'j.': 'adj.',
      'a.': 'adj.',
      'r.': 'adv.',
      'custom': '*',
    };
    return map[pos] || pos;
};

const WordDetail: React.FC<WordDetailProps> = ({ word, onClose, onUpdate, onRefresh }) => {
  const t = useTranslation();
  const library = useLibraryStore(state => state.library);
  
  const [phonetic, setPhonetic] = useState<string>('');
  const [dictEntry, setDictEntry] = useState<DictEntry | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isEditingMeanings, setIsEditingMeanings] = useState(false);
  const [editingContextId, setEditingContextId] = useState<string | null>(null);
  const [editNote, setEditNote] = useState('');
  const [localStatus, setLocalStatus] = useState<WordStatus>(word?.status || 'learning');
  const [newMeaning, setNewMeaning] = useState('');

  // Helper to get book title fallback
  const getBookTitle = (idOrTitle: string) => {
      if (idOrTitle && idOrTitle.length === 32 && !idOrTitle.includes(' ')) {
          const found = library.find(b => b.hash === idOrTitle);
          if (found) return found.title;
      }
      return idOrTitle || t('Unknown Source');
  };

  useEffect(() => {
    if (word) {
      // eslint-disable-next-line
      setIsLoading(true);
      lookupWords([word.word]).then(map => {
        const entry = map.get(word.word.toLowerCase());
        setPhonetic(entry?.phonetic || '');
        setDictEntry(entry || null);
        setLocalStatus(word.status || 'learning');
        setIsLoading(false);
      });
      // Reset edit state when word changes
      setIsEditingMeanings(false);
      setNewMeaning('');
    }
  }, [word]);

  const handleStartEdit = (ctxId: string, currentNote?: string) => {
    setEditingContextId(ctxId);
    setEditNote(currentNote || '');
  };

  const handleSaveNote = async (ctxId: string) => {
      if (word) {
          await vocabularyService.updateContext(word.word, ctxId, { translation: editNote });
          const ctx = word.contexts?.find(c => c.id === ctxId);
          if (ctx) ctx.translation = editNote;
          setEditingContextId(null);
      }
  };

  const handleDeleteWord = async () => {
    if (word) {
        // Phase 62: 删除 = 忘记一切，恢复为新词状态
        // 清除 selectedMeanings 确保卡片和行内一致
        await vocabularyService.upsertWord(word.word, { 
          status: 'deleted',
          selectedMeanings: []  // 清空用户选择
        });
        if (onUpdate) onUpdate(word.word, 'delete');
        if (onClose) onClose();
    }
  };

  const handleToggleStatus = async () => {
      if (word) {
          const newStatus = localStatus === 'learning' ? 'mastered' : 'learning';
          setLocalStatus(newStatus); 
          await vocabularyService.upsertWord(word.word, { status: newStatus });
          if (onUpdate) onUpdate({ ...word, status: newStatus }, 'update');
      }
  };
  
  // Combined meanings from Dictionary and Custom
  const allMeanings = useMemo(() => {
      const result: { pos: string; items: { text: string; isCustom: boolean }[] }[] = [];
      
      // 1. Dictionary Meanings (using shared parser)
      const parsed = parseTranslation(dictEntry?.translation);
      parsed.forEach(group => {
          result.push({
              pos: group.pos,
              items: group.meanings.map(m => ({ text: m, isCustom: false }))
          });
      });

      // 2. Custom Meanings
      if (word?.customMeanings) {
          const customGroup: { pos: string; items: { text: string; isCustom: boolean }[] } = { pos: 'custom', items: [] };
          
          word.customMeanings.forEach(m => {
             // Try to parse POS from custom meaning "n. apple"
             const match = m.match(/^([a-z]+\.)\s*(.*)/);
             if (match && match[1]) {
                 const outputPos = normalizePosLabel(match[1]);
                 
                 // Check if group exists
                 let group = result.find(g => g.pos === outputPos);
                 if (!group) {
                     group = { pos: outputPos, items: [] };
                     result.push(group);
                 }
                 group.items.push({ text: m, isCustom: true }); // Keep original text
             } else {
                 customGroup.items.push({ text: m, isCustom: true });
             }
          });

          if (customGroup.items.length > 0) {
              result.push(customGroup);
          }
      }

      // Sort groups: n., v., adj., adv., others
      const sortOrder = ['n.', 'v.', 'adj.', 'adv.', 'other', 'custom'];
      result.sort((a, b) => {
          const ia = sortOrder.indexOf(a.pos);
          const ib = sortOrder.indexOf(b.pos);
          return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
      });

      return result;

  }, [dictEntry, word]);

  // Meaning toggle handler
  const handleToggleMeaning = async (fullText: string) => {
      if (!word) return;
      
      const key = fullText;
      
      let newSelected = [...(word.selectedMeanings || [])];
      const isSelected = newSelected.includes(key);
      
      if (isSelected) {
          newSelected = newSelected.filter(k => k !== key);
      } else {
          newSelected.push(key);
      }
      
      await vocabularyService.upsertWord(word.word, { selectedMeanings: newSelected });
      if (onUpdate) onUpdate({ ...word, selectedMeanings: newSelected }, 'update');
      if (onRefresh) onRefresh();
  };

  // const isMeaningSelected = ... (Removed, logic moved to render loop)
  
  // Custom Meaning Handlers ...
  const handleAddCustomMeaning = async () => {
      if (!word || !newMeaning.trim()) return;
      const current = word.customMeanings || [];
      const updated = [...current, newMeaning.trim()];
      
      await vocabularyService.upsertWord(word.word, { customMeanings: updated });
      // Auto-select the new meaning? Optional.
      
      if (onUpdate) onUpdate({ ...word, customMeanings: updated }, 'update');
      if (onRefresh) onRefresh();
      setNewMeaning('');
  };

  const handleDeleteCustom = async (text: string) => {
      if (!word) return;
      const current = word.customMeanings || [];
      const updated = current.filter(m => m !== text);
      
      // Also remove from selected if present
      const currentSelected = word.selectedMeanings || [];
      const updatedSelected = currentSelected.filter(m => m !== text);

      await vocabularyService.upsertWord(word.word, { 
          customMeanings: updated,
          selectedMeanings: updatedSelected
      });
      
      if (onUpdate) onUpdate({ ...word, customMeanings: updated, selectedMeanings: updatedSelected }, 'update');
      if (onRefresh) onRefresh();
  };

  if (!word) {
    return (
      <div className="h-full flex items-center justify-center text-white/20">
        {t('Select Vocabulary')}
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col bg-neutral-900 border-l border-white/5">
      {/* 顶部导航 (Mobile only) */}
      <div className="md:hidden flex items-center p-4 border-b border-white/5">
        <button onClick={onClose} className="text-white/60 hover:text-white mr-4">
          ← {t('Go Back')}
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-6 md:p-10 space-y-8">
        {/* Header & Actions */}
        <div className="flex justify-between items-start">
            <div>
                <h1 className="text-4xl font-bold text-white mb-2">{word.word}</h1>
                <div className="flex items-center gap-4 text-white/50">
                    {phonetic && <span className="font-mono text-sm">/{phonetic}/</span>}
                    <span className={`text-xs px-2 py-0.5 rounded-full border capitalize ${
                        localStatus === 'mastered' 
                        ? 'bg-green-500/10 text-green-400 border-green-500/20' 
                        : 'bg-white/5 text-white/60 border-white/10'
                    }`}>
                    {localStatus === 'learning' ? t('Learning') : t('Mastered')}
                    </span>
                </div>
            </div>
            
            {/* Action Buttons */}
            <div className="flex gap-2">
                <button 
                    onClick={handleToggleStatus}
                    className="p-2 rounded-lg bg-white/5 hover:bg-white/10 text-white/60 hover:text-green-400 transition-colors"
                    title={localStatus === 'learning' ? t('Mark as Mastered') : t('Mark as Learning')}
                >
                    <PiCheckCircle size={20} className={localStatus === 'mastered' ? 'text-green-400' : ''} />
                </button>
                <button 
                    onClick={handleDeleteWord}
                    className="p-2 rounded-lg bg-white/5 hover:bg-red-500/20 text-white/60 hover:text-red-400 transition-colors"
                    title={t('Delete Word')}
                >
                    <PiTrash size={20} />
                </button>
            </div>
        </div>

          {/* Meanings Content */}
          <div className="space-y-6">
            <div className="flex items-center justify-between">
              <h3 className="section-title mb-0">释义</h3>
              <button 
                onClick={() => setIsEditingMeanings(!isEditingMeanings)}
                className={`p-1.5 rounded-lg transition-colors ${
                  isEditingMeanings ? 'bg-accent/20 text-accent' : 'text-white/40 hover:text-white hover:bg-white/10'
                }`}
                title={isEditingMeanings ? "完成编辑" : "编辑释义"}
              >
                {isEditingMeanings ? <PiCheck size={16} /> : <PiPencilSimple size={16} />}
              </button>
            </div>

            <div className="space-y-4">
              {allMeanings.map((group) => (
                <div key={group.pos} className="animation-slide-up">
                  {/* <div className="text-xs text-white/40 font-mono mb-2 flex items-center gap-2">
                    <span className="w-1.5 h-1.5 rounded-full bg-accent/40"></span>
                    {group.pos}
                  </div> */}
                  <div className="flex flex-wrap gap-2">
                    {group.items.map((item, idx) => {
                        // 构造标准比对键 (Standard Key): "n. 会议"
                        const fullText = item.text.startsWith(group.pos) && group.pos !== 'custom'
                             ? item.text 
                             : (group.pos === 'custom' || group.pos === 'other' ? item.text : `${group.pos} ${item.text}`);
                        
                        // 1. 修复：释义高亮匹配逻辑
                        const isSelected = word.selectedMeanings?.includes(fullText);

                        return (
                          <button 
                            key={idx}
                            type="button"
                            className={`
                              group relative px-3 py-1 rounded-lg border cursor-pointer transition-all text-left flex flex-row items-baseline gap-2
                              ${isSelected 
                                ? 'bg-accent/20 border-accent/30 text-white shadow-sm shadow-accent/10' 
                                : isEditingMeanings 
                                    ? 'bg-white/5 border-white/10 text-white/60 hover:border-white/20' 
                                    : 'bg-white/5 border-white/10 text-white/60 hover:bg-white/10'
                              }
                            `}
                            onClick={() => handleToggleMeaning(fullText)}
                          >
                            {/* 2. 优化：释义 UI 紧凑化 */}
                            {group.pos !== 'custom' && group.pos !== 'other' && (
                                <span className={`text-xs italic ${isSelected ? 'text-white/60' : 'text-neutral-500'}`}>
                                    {group.pos}
                                </span>
                            )}
                            <span className={isSelected ? 'font-medium' : ''}>
                                {item.text}
                            </span>
                            
                            {/* Delete custom meaning button */}
                            {isEditingMeanings && item.isCustom && (
                                <button
                                    className="absolute -top-1 -right-1 w-4 h-4 bg-red-500 rounded-full flex items-center justify-center text-white opacity-0 group-hover:opacity-100 transition-opacity shadow-sm z-10"
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        handleDeleteCustom(item.text); 
                                    }}
                                >
                                    <PiTrash size={10} />
                                </button>
                            )}
                          </button>
                        );
                    })}
                  </div>
                </div>
              ))}

              {/* Add Custom Meaning Input */}
              {isEditingMeanings && (
                  <div className="mt-4 pt-4 border-t border-white/10 animate-fade-in">
                      <div className="text-xs text-white/40 mb-2">添加自定义释义</div>
                      <div className="flex gap-2">
                          <input
                              type="text"
                              value={newMeaning}
                              onChange={(e) => setNewMeaning(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') handleAddCustomMeaning();
                              }}
                              placeholder="例如: n. 苹果"
                              className="flex-1 bg-black/20 border border-white/10 rounded-lg px-3 py-1.5 text-sm text-white focus:border-accent/50 outline-none"
                          />
                          <button
                              onClick={handleAddCustomMeaning}
                              disabled={!newMeaning.trim()}
                              className="px-3 py-1.5 bg-white/10 hover:bg-white/20 disabled:opacity-50 rounded-lg text-white transition-colors"
                          >
                              <PiPlus size={16} />
                          </button>
                      </div>
                  </div>
              )}
              
              {!isLoading && allMeanings.length === 0 && (
                  <div className="text-center py-8 text-white/20 text-sm">
                      暂无释义，点击上方编辑按钮添加
                  </div>
              )}
            </div>
          </div>


        {/* Contexts */}
        <div className="space-y-4">
            <h3 className="text-sm font-medium text-white/40 uppercase tracking-widest">{t('Contexts')} ({word.contexts?.length || 0})</h3>
            <div className="space-y-4">
                {word.contexts && word.contexts.length > 0 ? (
                    word.contexts.map((ctx) => (
                        <div key={ctx.id || ctx.timestamp} className="p-4 rounded-xl bg-white/5 border border-white/5 hover:border-white/10 transition-colors group">
                            <blockquote className="text-lg text-gray-300 leading-relaxed font-serif mb-3 border-l-2 border-white/20 pl-4">
                                &quot;{ctx.text}&quot;
                            </blockquote>
                            
                            {/* Translation / Note Area */}

                            <div className="mb-3 pl-4">
                                {editingContextId === ctx.id ? (
                                    <div className="flex flex-col gap-2">
                                        <textarea
                                            className="w-full bg-black/20 border border-white/10 rounded p-2 text-sm text-white/80 focus:outline-none focus:border-indigo-500/50"
                                            rows={2}
                                            value={editNote}
                                            onChange={(e) => setEditNote(e.target.value)}
                                            placeholder={t('Add your notes here...')}
                                        />
                                        <div className="flex gap-2 justify-end">
                                            <button 
                                                onClick={() => setEditingContextId(null)}
                                                className="text-xs text-white/40 hover:text-white"
                                            >
                                                {t('Cancel')}
                                            </button>
                                            <button 
                                                onClick={() => handleSaveNote(ctx.id)}
                                                className="text-xs bg-indigo-600 text-white px-3 py-1 rounded hover:bg-indigo-500"
                                            >
                                                {t('Save')}
                                            </button>
                                        </div>
                                    </div>
                                ) : (
                                    <div className="group/note flex items-start gap-2">
                                        {ctx.translation ? (
                                            <p className="text-sm text-indigo-300/80">{ctx.translation}</p>
                                        ) : (
                                            <button 
                                                className="text-sm text-white/20 italic opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer hover:text-white" 
                                                onClick={() => handleStartEdit(ctx.id)}
                                            >
                                                {t('Edit Note')}
                                            </button>
                                        )}
                                        {ctx.translation && (
                                            <button 
                                                className="opacity-0 group-hover/note:opacity-100 text-white/20 hover:text-white transition-opacity ml-2"
                                                onClick={() => handleStartEdit(ctx.id, ctx.translation)}
                                            >
                                                ✎
                                            </button>
                                        )}
                                    </div>
                                )}
                            </div>

                            <div className="flex items-center justify-between text-xs text-white/30">
                                <span>{t('Source')}: 《{getBookTitle(ctx.sourceTitle || ctx.sourceBook)}》</span>
                                <span>{new Date(ctx.timestamp).toLocaleDateString()}</span>
                            </div>
                        </div>
                    ))
                ) : (
                    <div className="text-white/30 text-sm">{t('No contexts available')}</div>
                )}
            </div>
        </div>
        
        {/* Notes (Placeholder) */}
        <div className="space-y-4">
           <h3 className="text-sm font-medium text-white/40 uppercase tracking-widest">{t('Notes')}</h3>
           <textarea 
             className="w-full bg-black/20 text-white/80 p-4 rounded-lg border border-white/10 focus:border-white/30 outline-none resize-none h-32 text-sm"
             placeholder={t('Add your notes here...')}
             defaultValue={word.customNote || ''}
             onBlur={(e) => {
                 // 简单保存笔记
                 if (e.target.value !== word.customNote) {
                     vocabularyService.upsertWord(word.word, { customNote: e.target.value });
                 }
             }}
           />
        </div>
      </div>
    </div>
  );
};

export default WordDetail;
