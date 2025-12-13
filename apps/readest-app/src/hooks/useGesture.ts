import { useCallback, useRef } from 'react';

/**
 * 手势类型
 */
export type GestureType = 'tap' | 'swipe-up' | 'swipe-down';

/**
 * 手势配置
 */
interface UseGestureOptions {
  onTap?: () => void;
  onSwipeUp?: () => void;
  onSwipeDown?: () => void;
  swipeThreshold?: number;  // 滑动阈值（px），默认 30
  tapThreshold?: number;    // 点击阈值（px），默认 5
}

/**
 * 手势检测 Hook
 * 
 * 支持三种手势：
 * - 点击 (Tap): 移动距离 < tapThreshold
 * - 上滑 (Swipe Up): 向上移动 > swipeThreshold
 * - 下滑 (Swipe Down): 向下移动 > swipeThreshold
 * 
 * 用法：
 * ```tsx
 * const gestureHandlers = useGesture({
 *   onTap: () => console.log('tap'),
 *   onSwipeUp: () => console.log('swipe up'),
 *   onSwipeDown: () => console.log('swipe down'),
 * });
 * 
 * <button {...gestureHandlers}>Click or Swipe</button>
 * ```
 */
export const useGesture = (options: UseGestureOptions) => {
  const {
    onTap,
    onSwipeUp,
    onSwipeDown,
    swipeThreshold = 30,
    tapThreshold = 5,
  } = options;

  const startY = useRef<number>(0);
  const isDragging = useRef<boolean>(false);
  const elementRef = useRef<HTMLElement | null>(null);

  const handlePointerDown = useCallback((e: React.PointerEvent) => {
    startY.current = e.clientY;
    isDragging.current = true;
    elementRef.current = e.currentTarget as HTMLElement;
    
    // 捕获指针以接收后续事件
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  }, []);

  const handlePointerMove = useCallback((e: React.PointerEvent) => {
    if (!isDragging.current || !elementRef.current) return;
    
    const deltaY = e.clientY - startY.current;
    
    // 跟手阻尼效果（最大位移 10px）
    const dampedDelta = Math.sign(deltaY) * Math.min(Math.abs(deltaY) * 0.3, 10);
    elementRef.current.style.transform = `translateY(${dampedDelta}px)`;
  }, []);

  const handlePointerUp = useCallback((e: React.PointerEvent) => {
    if (!isDragging.current) return;
    
    const deltaY = e.clientY - startY.current;
    isDragging.current = false;
    
    // 复位样式
    if (elementRef.current) {
      elementRef.current.style.transform = '';
    }
    
    // 释放指针捕获
    (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
    
    // 手势判定
    if (Math.abs(deltaY) < tapThreshold) {
      // 点击
      onTap?.();
    } else if (deltaY < -swipeThreshold) {
      // 上滑（Y 减小）
      onSwipeUp?.();
    } else if (deltaY > swipeThreshold) {
      // 下滑（Y 增大）
      onSwipeDown?.();
    } else {
      // 移动距离不够，视为点击
      onTap?.();
    }
  }, [onTap, onSwipeUp, onSwipeDown, swipeThreshold, tapThreshold]);

  const handlePointerCancel = useCallback((e: React.PointerEvent) => {
    isDragging.current = false;
    if (elementRef.current) {
      elementRef.current.style.transform = '';
    }
    (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
  }, []);

  // 返回绑定到元素的事件处理器
  return {
    onPointerDown: handlePointerDown,
    onPointerMove: handlePointerMove,
    onPointerUp: handlePointerUp,
    onPointerCancel: handlePointerCancel,
    style: { touchAction: 'none' } as React.CSSProperties,  // 禁用浏览器默认触摸行为
  };
};

export default useGesture;
