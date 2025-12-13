/**
 * 单词卡片配色方案
 * 
 * 三套顶级配色：
 * A: Obsidian Deep (黑曜石·深邃) - Linear/Vercel 极简风
 * B: Cyber Glass (赛博·磨砂) - macOS 磨砂玻璃质感
 * C: Warm Paper (暖调·墨水) - 护眼阅读模式
 */

export type CardTheme = 'obsidian' | 'cyber' | 'warm';

export interface CardThemeConfig {
  name: string;
  label: string;
  description: string;
  // 头部渐变
  headerGradient: string;
  headerText: string;
  // 卡片主体
  cardBg: string;
  cardBorder: string;
  cardShadow: string;
  // 内容区
  contentBg: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  // 高亮色
  accentColor: string;
  accentLight: string;
  accentText: string;
  // 胶囊标签
  tagBg: string;
  tagBgSelected: string;
  tagText: string;
  tagTextSelected: string;
  // 按钮
  buttonHoverBg: string;
  // 特殊效果
  backdropBlur?: string;
  glowEffect?: string;
}

export const cardThemes: Record<CardTheme, CardThemeConfig> = {
  /**
   * 方案 A: Obsidian Deep (黑曜石·深邃)
   * 风格：Linear/Vercel 极致极简主义
   * 特点：纯粹的黑与灰，冷调靛青色高亮
   */
  obsidian: {
    name: 'obsidian',
    label: '黑曜石·深邃',
    description: '极简主义，专注阅读',
    // 头部：深灰渐变
    headerGradient: 'linear-gradient(135deg, #1a1a2e 0%, #16213e 100%)',
    headerText: '#e4e4e7',
    // 卡片：纯黑
    cardBg: '#0a0a0f',
    cardBorder: '1px solid rgba(99, 102, 241, 0.15)',
    cardShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.8)',
    // 内容
    contentBg: '#0a0a0f', 
    textPrimary: '#fafafa',
    textSecondary: '#a1a1aa',
    textMuted: '#52525b',
    // 高亮：靛青色
    accentColor: '#6366f1',
    accentLight: 'rgba(99, 102, 241, 0.15)',
    accentText: '#818cf8',
    // 胶囊
    tagBg: 'rgba(39, 39, 42, 0.8)',
    tagBgSelected: '#6366f1',
    tagText: '#a1a1aa',
    tagTextSelected: '#ffffff',
    // 按钮
    buttonHoverBg: 'rgba(99, 102, 241, 0.1)',
  },

  /**
   * 方案 B: Cyber Glass (赛博·磨砂)
   * 风格：macOS/iOS 磨砂玻璃质感
   * 特点：半透明高模糊，霓虹紫高亮，边框发光
   */
  cyber: {
    name: 'cyber',
    label: '赛博·磨砂',
    description: '现代科技感，视觉享受',
    // 头部：紫红渐变
    headerGradient: 'linear-gradient(135deg, rgba(139, 92, 246, 0.9) 0%, rgba(217, 70, 239, 0.9) 50%, rgba(236, 72, 153, 0.9) 100%)',
    headerText: '#ffffff',
    // 卡片：磨砂玻璃
    cardBg: 'rgba(15, 15, 25, 0.75)',
    cardBorder: '1px solid rgba(217, 70, 239, 0.3)',
    cardShadow: '0 25px 50px -12px rgba(139, 92, 246, 0.25), 0 0 40px rgba(217, 70, 239, 0.1)',
    // 内容
    contentBg: 'rgba(15, 15, 25, 0.6)',
    textPrimary: '#faf5ff',
    textSecondary: '#c4b5fd',
    textMuted: '#7c3aed',
    // 高亮：霓虹紫
    accentColor: '#d946ef',
    accentLight: 'rgba(217, 70, 239, 0.2)',
    accentText: '#f0abfc',
    // 胶囊
    tagBg: 'rgba(139, 92, 246, 0.15)',
    tagBgSelected: 'linear-gradient(135deg, #8b5cf6 0%, #d946ef 100%)',
    tagText: '#c4b5fd',
    tagTextSelected: '#ffffff',
    // 按钮
    buttonHoverBg: 'rgba(217, 70, 239, 0.15)',
    // 特殊效果
    backdropBlur: 'blur(20px)',
    glowEffect: '0 0 20px rgba(217, 70, 239, 0.3)',
  },

  /**
   * 方案 C: Warm Paper (暖调·墨水)
   * 风格：物理纸质书在暗灯光下的感觉
   * 特点：暖灰/石色基底，琥珀色高亮，护眼
   */
  warm: {
    name: 'warm',
    label: '暖调·墨水',
    description: '护眼模式，舒适阅读',
    // 头部：暖褐渐变
    headerGradient: 'linear-gradient(135deg, #44403c 0%, #292524 100%)',
    headerText: '#fef3c7',
    // 卡片：暖石色
    cardBg: '#1c1917',
    cardBorder: '1px solid rgba(251, 191, 36, 0.15)',
    cardShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.6)',
    // 内容
    contentBg: '#1c1917',
    textPrimary: '#fef3c7',
    textSecondary: '#d6d3d1',
    textMuted: '#78716c',
    // 高亮：琥珀色
    accentColor: '#f59e0b',
    accentLight: 'rgba(251, 191, 36, 0.15)',
    accentText: '#fbbf24',
    // 胶囊
    tagBg: 'rgba(68, 64, 60, 0.8)',
    tagBgSelected: '#f59e0b',
    tagText: '#a8a29e',
    tagTextSelected: '#1c1917',
    // 按钮
    buttonHoverBg: 'rgba(251, 191, 36, 0.1)',
  },
};

// 默认主题
export const defaultCardTheme: CardTheme = 'obsidian';

// 获取主题配置
export const getCardTheme = (theme: CardTheme): CardThemeConfig => {
  return cardThemes[theme] || cardThemes[defaultCardTheme];
};

// 主题列表（用于选择器）
export const cardThemeList = Object.values(cardThemes);
