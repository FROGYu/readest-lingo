/**
 * ECDICT 词典服务
 * 
 * 通过 Tauri 命令调用 Rust 端的 SQLite 查询
 * 提供批量查词接口，性能优异
 */

import { isTauriAppPlatform } from '@/services/environment';

export interface DictEntry {
  word: string;
  translation: string;
  phonetic?: string;
  /** 词频/排名（数值越小越常见，用于分级过滤） */
  frq?: number;
  /** 等级标签（如 "zk,gk,cet4,cet6,ky,toefl,ielts,gre"） */
  tag?: string;
  /** 英文释义 */
  definition?: string;
  /** 词性（如 "n. / v. / adj."） */
  pos?: string;
  /** 时态变化（如 "p:did/d:done/i:doing/3:does"） */
  exchange?: string;
}

/**
 * 检查运行环境是否支持词典
 * 使用项目统一的平台检测方法
 */
export const isTauriEnvironment = (): boolean => {
  const platform = process.env['NEXT_PUBLIC_APP_PLATFORM'];
  const result = isTauriAppPlatform();
  console.log('[DictionaryService] NEXT_PUBLIC_APP_PLATFORM =', platform, '| isTauri =', result);
  return result;
};

/**
 * 动态获取 Tauri invoke 函数
 * 避免在 Web 模式下静态导入 @tauri-apps/api
 */
const getInvoke = async () => {
  if (!isTauriEnvironment()) {
    return null;
  }
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    return invoke;
  } catch {
    return null;
  }
};

/**
 * 批量查询单词
 * @param words 要查询的单词列表
 * @returns 词典条目映射表（key 为小写单词）
 */
export const lookupWords = async (
  words: string[]
): Promise<Map<string, DictEntry>> => {
  const invoke = await getInvoke();
  if (!invoke) {
    return new Map();
  }

  try {
    const result = await invoke<Record<string, DictEntry>>('lookup_words', {
      words,
    });
    return new Map(Object.entries(result));
  } catch (error) {
    console.error('[Dictionary] Lookup failed:', error);
    return new Map();
  }
};

/**
 * 检查词典是否可用
 */
export const checkDictionary = async (): Promise<boolean> => {
  const invoke = await getInvoke();
  if (!invoke) {
    return false;
  }

  try {
    return await invoke<boolean>('check_dictionary');
  } catch (error) {
    console.error('[Dictionary] Check failed:', error);
    return false;
  }
};

/**
 * 获取词典信息
 */
export const getDictionaryInfo = async (): Promise<string | null> => {
  const invoke = await getInvoke();
  if (!invoke) {
    return null;
  }

  try {
    return await invoke<string>('get_dictionary_info');
  } catch (error) {
    console.error('[Dictionary] Get info failed:', error);
    return null;
  }
};

/**
 * 检查移动端是否需要初始化词典
 */
export const needsDictionaryInit = async (): Promise<boolean> => {
  const invoke = await getInvoke();
  if (!invoke) {
    return false;
  }

  try {
    return await invoke<boolean>('needs_dictionary_init');
  } catch (error) {
    console.error('[Dictionary] Check init failed:', error);
    return false;
  }
};

/**
 * 获取词典目标路径（移动端）
 */
export const getDictionaryTargetPath = async (): Promise<string | null> => {
  const invoke = await getInvoke();
  if (!invoke) {
    return null;
  }

  try {
    return await invoke<string>('get_dictionary_target_path');
  } catch (error) {
    console.error('[Dictionary] Get target path failed:', error);
    return null;
  }
};

/**
 * 初始化移动端词典
 * 
 * 首次启动时将词典从 assets 复制到 app_data_dir
 * 使用 Rust 端的 copy_dictionary_to_app_data 命令
 * 
 * 注意：数据库约 300MB (压缩后)，首次复制可能需要 10-30 秒
 */
export const initDictionaryForMobile = async (): Promise<boolean> => {
  const invoke = await getInvoke();
  if (!invoke) {
    console.log('[Dictionary] Not in Tauri environment, skip init');
    return false;
  }

  try {
    // 检查是否需要初始化
    const needsInit = await needsDictionaryInit();
    console.log('[Dictionary] needsInit =', needsInit);
    
    if (!needsInit) {
      console.log('[Dictionary] Already initialized, skip');
      return true;
    }

    console.log('[Dictionary] Starting mobile dictionary initialization...');
    
    // 显示加载提示
    const { eventDispatcher } = await import('@/utils/event');
    eventDispatcher.dispatch('toast', {
      message: '正在初始化词典数据库，请稍候...',
      type: 'info',
      timeout: 60000,  // 长时间显示
    });
    
    // 使用 Rust 命令复制词典
    // 这个命令使用 Tauri 的 asset resolver 直接读取 APK 内的资源
    console.log('[Dictionary] Calling Rust copy_dictionary_to_app_data...');
    const result = await invoke<string>('copy_dictionary_to_app_data');
    
    console.log('[Dictionary] ✅ Copy result:', result);
    
    // 验证数据库是否可用
    try {
      const info = await invoke<string>('get_dictionary_info');
      console.log('[Dictionary] ✅ Database verified:', info);
      eventDispatcher.dispatch('toast', {
        message: `词典初始化成功: ${info}`,
        type: 'success',
        timeout: 5000,
      });
    } catch (verifyError) {
      console.error('[Dictionary] ❌ Database verification failed:', verifyError);
      eventDispatcher.dispatch('toast', {
        message: `词典复制成功但验证失败: ${verifyError}`,
        type: 'warning',
        timeout: 8000,
      });
    }
    
    return true;
  } catch (error) {
    console.error('[Dictionary] Init failed:', error);
    const { eventDispatcher } = await import('@/utils/event');
    eventDispatcher.dispatch('toast', {
      message: `词典初始化失败: ${error}`,
      type: 'error',
      timeout: 8000,
    });
    return false;
  }
};

/**
 * 导入词典文件
 * 
 * 打开文件选择对话框，让用户选择 stardict.db 文件
 * 然后复制到 app_data_dir
 */
export const importDictionary = async (): Promise<boolean> => {
  const invoke = await getInvoke();
  if (!invoke) {
    console.log('[Dictionary] Not in Tauri environment');
    return false;
  }

  try {
    console.log('[Dictionary] Opening file picker...');
    
    // 使用 Tauri 文件对话框
    const { open } = await import('@tauri-apps/plugin-dialog');
    
    const selected = await open({
      multiple: false,
      filters: [{
        name: 'SQLite Database',
        extensions: ['db', 'sqlite', 'sqlite3']
      }],
      title: '选择词典文件 (stardict.db)',
    });

    if (!selected) {
      console.log('[Dictionary] User cancelled file selection');
      return false;
    }

    console.log('[Dictionary] Selected file:', selected);

    // 获取目标目录（用于日志）
    const { appDataDir } = await import('@tauri-apps/api/path');
    const { mkdir } = await import('@tauri-apps/plugin-fs');
    
    const dataDir = await appDataDir();
    console.log('[Dictionary] App data dir:', dataDir);
    
    // 确保目录存在
    try {
      await mkdir(dataDir, { recursive: true });
    } catch {
      // 目录可能已存在
    }

    console.log('[Dictionary] Target dir:', dataDir);

    // 复制文件
    const { eventDispatcher } = await import('@/utils/event');
    eventDispatcher.dispatch('toast', {
      message: '正在导入词典...',
      type: 'info',
      timeout: 120000,  // 大文件可能需要更长时间
    });

    // Android content:// URI 需要通过 Rust 端的 android-fs 插件处理
    // 调用 Rust 命令来读取 URI 并复制到目标位置
    console.log('[Dictionary] Calling Rust import_dictionary_from_uri...');
    const result = await invoke<string>('import_dictionary_from_uri', { uri: selected });
    console.log('[Dictionary] Import result:', result);
    
    // 验证导入的文件
    try {
      const info = await invoke<string>('get_dictionary_info');
      console.log('[Dictionary] ✅ Import verified:', info);
      eventDispatcher.dispatch('toast', {
        message: `词典导入成功: ${info}`,
        type: 'success',
        timeout: 5000,
      });
      return true;
    } catch (verifyError) {
      console.error('[Dictionary] ❌ Verification failed:', verifyError);
      eventDispatcher.dispatch('toast', {
        message: `文件导入了但无法读取，请确保文件是有效的 stardict.db`,
        type: 'error',
        timeout: 8000,
      });
      return false;
    }
  } catch (error) {
    console.error('[Dictionary] Import failed:', error);
    const { eventDispatcher } = await import('@/utils/event');
    eventDispatcher.dispatch('toast', {
      message: `词典导入失败: ${error}`,
      type: 'error',
      timeout: 8000,
    });
    return false;
  }
};

/**
 * 删除已导入的词典
 */
export const deleteDictionary = async (): Promise<boolean> => {
  const invoke = await getInvoke();
  if (!invoke) return false;

  try {
    const { appDataDir } = await import('@tauri-apps/api/path');
    const { remove } = await import('@tauri-apps/plugin-fs');
    
    const dataDir = await appDataDir();
    const targetPath = `${dataDir}stardict.db`;
    
    await remove(targetPath);
    console.log('[Dictionary] Deleted dictionary at:', targetPath);
    
    const { eventDispatcher } = await import('@/utils/event');
    eventDispatcher.dispatch('toast', {
      message: '词典已删除',
      type: 'info',
      timeout: 3000,
    });
    return true;
  } catch (error) {
    console.error('[Dictionary] Delete failed:', error);
    return false;
  }
};
