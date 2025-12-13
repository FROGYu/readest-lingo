import React from 'react';
import { UserWord } from '@/services/vocabularyService';

interface WordListProps {
  words: UserWord[];
  selectedWord: UserWord | null;
  onSelect: (word: UserWord) => void;
  className?: string;
}

const WordList: React.FC<WordListProps> = ({ words, selectedWord, onSelect, className = '' }) => {
  return (
    <div className={`overflow-y-auto ${className}`}>
      {words.length === 0 ? (
        <div className="p-8 text-center text-white/30 text-sm">
          暂无单词，去阅读中收集吧
        </div>
      ) : (
        <div className="divide-y divide-white/5">
          {words.map((word) => {
            const isSelected = selectedWord?.word === word.word;
            return (
              <div
                key={word.word}
                role="button"
                tabIndex={0}
                onClick={() => onSelect(word)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    onSelect(word);
                  }
                }}
                className={`
                  group px-4 py-3 cursor-pointer transition-colors outline-none focus:bg-white/10
                  ${isSelected ? 'bg-white/10' : 'hover:bg-white/5'}
                `}
              >
                <div className="flex items-center justify-between">
                  <div>
                    <div className="flex items-baseline gap-2">
                      <span className={`font-semibold text-sm ${isSelected ? 'text-white' : 'text-gray-200'}`}>
                        {word.word}
                      </span>
                      {word.proficiency > 0 && (
                        <div className="flex gap-0.5">
                          {[...Array(5)].map((_, i) => (
                            <div
                              key={i}
                              className={`w-1 h-1 rounded-full ${
                                i < word.proficiency ? 'bg-green-500' : 'bg-white/10'
                              }`}
                            />
                          ))}
                        </div>
                      )}
                    </div>
                    <div className="text-xs text-white/40 mt-0.5 truncate max-w-[180px]">
                      {word.selectedMeanings && word.selectedMeanings.length > 0
                        ? word.selectedMeanings.join('，')
                        : '(包含 ' + (word.customMeanings?.length || 0) + ' 个义项)'}
                    </div>
                  </div>
                  
                  {/* Status Indicator or Icon */}
                  {word.status === 'mastered' && (
                    <span className="text-green-500 text-[10px] border border-green-500/30 px-1 rounded">
                      已掌握
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default WordList;
