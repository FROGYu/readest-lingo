'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { PiArrowLeft, PiBooks } from 'react-icons/pi';
import { UserWord, vocabularyService } from '@/services/vocabularyService';
import WordList from './components/WordList';
import WordDetail from './components/WordDetail';
import DebugConsole from './components/DebugConsole';
// ...
import { useTranslation } from '@/hooks/useTranslation';

export default function VocabularyPage() {
  const t = useTranslation();
  const router = useRouter();
  const [words, setWords] = useState<UserWord[]>([]);
  const [filterMode, setFilterMode] = useState<'learning' | 'mastered' | 'all'>('learning');
  // ...
  const [selectedWord, setSelectedWord] = useState<UserWord | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshTrigger, setRefreshTrigger] = useState(0);

  // 加载数据
  useEffect(() => {
    let mounted = true;
    const init = async () => {
      setLoading(true);
      try {
        await vocabularyService.init();
        // Phase 61: 强制从 DB 重新加载，确保获取最新数据
        await vocabularyService.loadCache();
        let all = vocabularyService.getAllWords();
        // Filter based on mode
        if (filterMode !== 'all') {
            all = all.filter(w => w.status === filterMode);
        } else {
            all = all.filter(w => w.status !== 'deleted');
        }
        
        all.sort((a, b) => b.updatedAt - a.updatedAt);
        if (mounted) setWords(all);
      } finally {
        if (mounted) setLoading(false);
      }
    };
    init();
    return () => { mounted = false; };
  }, [filterMode, refreshTrigger]);

  // Phase 61: 监听阅读器的词库更新事件，实现实时同步
  useEffect(() => {
    const handleVocabUpdate = () => {
      setRefreshTrigger(prev => prev + 1);
    };
    window.addEventListener('vocabulary-updated', handleVocabUpdate);
    return () => window.removeEventListener('vocabulary-updated', handleVocabUpdate);
  }, []);

  // 选中处理
  const handleSelect = (word: UserWord) => {
    setSelectedWord(word);
  };

  const handleRefresh = () => {
      setRefreshTrigger(prev => prev + 1);
  };

  // 处理单词更新 (删除或状态变更)
  const handleWordUpdate = (word: UserWord | string, action: 'update' | 'delete') => {
      const wordText = typeof word === 'string' ? word : word.word;
      
      if (action === 'delete') {
          // 软删除: 从当前列表中移除，后台已设为 deleted
          setWords(prev => prev.filter(w => w.word !== wordText));
          if (selectedWord?.word === wordText) {
              setSelectedWord(null);
          }
      } else if (action === 'update') {
          // 更新列表中的状态
          const updatedWord = typeof word === 'string' ? vocabularyService.getWord(wordText) : word;
          if (updatedWord) {
             if (filterMode !== 'all' && updatedWord.status !== filterMode) {
                 // Remove if it no longer matches filter
                 setWords(prev => prev.filter(w => w.word !== wordText));
                 if (selectedWord?.word === wordText) setSelectedWord(null);
             } else {
                 setWords(prev => prev.map(w => w.word === wordText ? { ...updatedWord } : w));
                 // 如果当前选中，也要更新选中态
                 if (selectedWord?.word === wordText) {
                     setSelectedWord({ ...updatedWord });
                 }
             }
          }
      }
  };

  return (
    <div className="h-full flex flex-col bg-neutral-900 text-white overflow-hidden">
      {/* Top Navigation Bar - Mobile & Desktop */}
      <div 
        className="flex-none min-h-14 border-b border-white/10 flex items-center px-4 gap-4 bg-neutral-900 z-50"
        style={{ paddingTop: 'max(16px, env(safe-area-inset-top, 0px))' }}
      >
          <button 
            onClick={() => router.back()}
            className="p-2 hover:bg-white/10 rounded-full transition-colors text-white/70 hover:text-white"
            title={t('Back to Library')}
          >
            <PiArrowLeft size={20} />
          </button>
          <div className="flex items-center gap-2 text-lg font-semibold">
             <PiBooks className="text-indigo-400" />
             <span>{t('Vocabulary')}</span>
          </div>
      </div>

      <div className="flex-1 flex overflow-hidden">
        {/* List Column */}
        <div className={`
          flex-shrink-0 flex flex-col border-r border-white/10
          ${selectedWord ? 'hidden md:flex md:w-1/3 lg:w-1/4' : 'w-full'}
        `}>
            {/* Search and Filter */}
            <div className="flex flex-col border-b border-white/5 bg-neutral-900 sticky top-0 z-10">
                <div className="flex p-2 gap-1 border-b border-white/5">
                    {(['learning', 'mastered', 'all'] as const).map((mode) => (
                        <button
                            key={mode}
                            onClick={() => setFilterMode(mode)}
                            className={`flex-1 py-2 text-xs font-medium uppercase tracking-wider rounded-md transition-colors ${
                                filterMode === mode 
                                ? 'bg-indigo-600 text-white' 
                                : 'text-white/40 hover:bg-white/5 hover:text-white'
                            }`}
                        >
                            {t(mode === 'all' ? 'All' : mode === 'learning' ? 'Learning' : 'Mastered')}
                        </button>
                    ))}
                </div>
                <div className="p-4">
                    <input 
                      type="text" 
                      placeholder={t('Search Vocabulary...')} 
                      className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-white/30"
                      onChange={(e) => {
                          const v = e.target.value.toLowerCase();
                          const all = vocabularyService.getAllWords();
                          setWords(all.filter(w => w.word.toLowerCase().includes(v)));
                      }}
                    />
                </div>
            </div>
            
            {loading ? (
                <div className="flex-1 flex items-center justify-center text-white/30">
                    <span className="loading loading-spinner loading-md"></span>
                </div>
            ) : (
                <WordList 
                  words={words} 
                  selectedWord={selectedWord} 
                  onSelect={handleSelect} 
                  className="flex-1"
                />
            )}
        </div>

        {/* Detail Column */}
        <div className={`
          flex-1 flex flex-col bg-neutral-900
          ${selectedWord ? 'fixed inset-0 z-50 md:static md:inset-auto' : 'hidden md:flex'}
        `}>
        <WordDetail 
            key={selectedWord?.word}
            word={selectedWord} 
            onClose={() => setSelectedWord(null)}
            onUpdate={handleWordUpdate}
            onRefresh={handleRefresh}
          />
        </div>
      </div>
      
      {/* 调试控制台 - 用于 Android 排错 */}
      <DebugConsole />
    </div>
  );
};
