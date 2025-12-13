'use client';

import React, { useState, useEffect, useRef } from 'react';
import { PiTerminal, PiCopy, PiTrash, PiCaretDown, PiCaretUp, PiUploadSimple } from 'react-icons/pi';
import { lookupWords, checkDictionary, getDictionaryInfo, importDictionary, deleteDictionary } from '@/services/dictionaryService';

interface LogEntry {
  time: string;
  level: 'log' | 'warn' | 'error';
  message: string;
}

export default function DebugConsole() {
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [expanded, setExpanded] = useState(true);
  const [testResult, setTestResult] = useState<string>('');
  const logRef = useRef<HTMLDivElement>(null);

  // 拦截 console 输出
  useEffect(() => {
    const originalLog = console.log;
    const originalWarn = console.warn;
    const originalError = console.error;

    const addLog = (level: 'log' | 'warn' | 'error', ...args: unknown[]) => {
      const message = args.map(a => 
        typeof a === 'object' ? JSON.stringify(a, null, 2) : String(a)
      ).join(' ');
      
      // 只捕获词典相关的日志
      if (message.includes('[Dictionary]') || message.includes('dictionary') || message.includes('stardict')) {
        setLogs(prev => [...prev.slice(-100), {  // 保留最近 100 条
          time: new Date().toLocaleTimeString(),
          level,
          message
        }]);
      }
    };

    console.log = (...args) => {
      originalLog.apply(console, args);
      addLog('log', ...args);
    };
    console.warn = (...args) => {
      originalWarn.apply(console, args);
      addLog('warn', ...args);
    };
    console.error = (...args) => {
      originalError.apply(console, args);
      addLog('error', ...args);
    };

    return () => {
      console.log = originalLog;
      console.warn = originalWarn;
      console.error = originalError;
    };
  }, []);

  // 自动滚动到底部
  useEffect(() => {
    if (logRef.current) {
      logRef.current.scrollTop = logRef.current.scrollHeight;
    }
  }, [logs]);

  const handleCopy = async () => {
    const text = logs.map(l => `[${l.time}] [${l.level}] ${l.message}`).join('\n');
    try {
      await navigator.clipboard.writeText(text);
      alert('日志已复制到剪贴板');
    } catch {
      // Fallback
      const textarea = document.createElement('textarea');
      textarea.value = text;
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
      alert('日志已复制');
    }
  };

  const handleClear = () => {
    setLogs([]);
    setTestResult('');
  };

  const handleTestDictionary = async () => {
    setTestResult('测试中...');
    try {
      // 1. 检查词典
      console.log('[Dictionary] === 开始测试词典 ===');
      
      const available = await checkDictionary();
      console.log('[Dictionary] checkDictionary =', available);
      
      if (available) {
        const info = await getDictionaryInfo();
        console.log('[Dictionary] getDictionaryInfo =', info);
        
        // 尝试查词
        console.log('[Dictionary] 尝试查词 ["hello", "world", "test"]...');
        const results = await lookupWords(['hello', 'world', 'test']);
        console.log('[Dictionary] lookupWords results:', results.size, 'entries found');
        
        if (results.size > 0) {
          const first = results.entries().next().value;
          console.log('[Dictionary] 示例结果:', first);
          setTestResult(`✅ 成功！找到 ${results.size} 个词条。\n${info}`);
        } else {
          setTestResult(`❌ 词典可用但查询无结果\n${info}`);
        }
      } else {
        setTestResult('❌ 词典不可用');
      }
    } catch (error) {
      console.error('[Dictionary] 测试失败:', error);
      setTestResult(`❌ 测试失败: ${error}`);
    }
  };

  const handleImportDictionary = async () => {
    setTestResult('选择文件...');
    console.log('[Dictionary] === 手动导入词典 ===');
    try {
      const result = await importDictionary();
      setTestResult(result ? '✅ 导入成功' : '❌ 导入失败或取消');
    } catch (error) {
      setTestResult(`❌ 导入错误: ${error}`);
    }
  };

  const handleDeleteDictionary = async () => {
    console.log('[Dictionary] === 删除词典 ===');
    try {
      const result = await deleteDictionary();
      setTestResult(result ? '🗑️ 已删除' : '❌ 删除失败');
    } catch (error) {
      setTestResult(`❌ 删除错误: ${error}`);
    }
  };

  return (
    <div className="fixed bottom-0 left-0 right-0 bg-black/90 text-white/80 z-[9999] border-t border-white/20">
      {/* eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions */}
      <div 
        className="flex items-center justify-between px-3 py-2 bg-neutral-800 cursor-pointer"
        onClick={() => setExpanded(!expanded)}
      >
        <div className="flex items-center gap-2">
          <PiTerminal size={16} />
          <span className="text-xs font-medium">调试控制台</span>
          <span className="text-xs text-white/40">({logs.length} 条日志)</span>
        </div>
        <div className="flex items-center gap-2">
          <button 
            onClick={(e) => { e.stopPropagation(); handleCopy(); }}
            className="p-1 hover:bg-white/10 rounded"
            title="复制日志"
          >
            <PiCopy size={14} />
          </button>
          <button 
            onClick={(e) => { e.stopPropagation(); handleClear(); }}
            className="p-1 hover:bg-white/10 rounded"
            title="清除日志"
          >
            <PiTrash size={14} />
          </button>
          {expanded ? <PiCaretDown size={14} /> : <PiCaretUp size={14} />}
        </div>
      </div>

      {expanded && (
        <div className="flex flex-col">
          {/* 操作按钮 */}
          <div className="flex flex-wrap gap-2 p-2 border-b border-white/10">
            <button 
              onClick={handleImportDictionary}
              className="px-3 py-1 text-xs bg-green-600 hover:bg-green-500 rounded flex items-center gap-1"
            >
              <PiUploadSimple size={12} />
              导入词典
            </button>
            <button 
              onClick={handleTestDictionary}
              className="px-3 py-1 text-xs bg-indigo-600 hover:bg-indigo-500 rounded"
            >
              测试词典
            </button>
            <button 
              onClick={handleDeleteDictionary}
              className="px-3 py-1 text-xs bg-red-600 hover:bg-red-500 rounded"
            >
              删除词典
            </button>
            {testResult && (
              <span className="text-xs text-yellow-400 flex-1 truncate">{testResult}</span>
            )}
          </div>

          {/* 日志输出 */}
          <div 
            ref={logRef}
            className="h-40 overflow-y-auto p-2 font-mono text-xs leading-relaxed"
          >
            {logs.length === 0 ? (
              <div className="text-white/30 text-center py-4">暂无日志，点击&quot;测试词典&quot;开始...</div>
            ) : (
              logs.map((log, i) => (
                <div 
                  key={i} 
                  className={`whitespace-pre-wrap break-all ${
                    log.level === 'error' ? 'text-red-400' :
                    log.level === 'warn' ? 'text-yellow-400' : 'text-green-400'
                  }`}
                >
                  <span className="text-white/40">[{log.time}]</span> {log.message}
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
