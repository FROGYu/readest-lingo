import clsx from 'clsx';
import React, { useState } from 'react';
import { useGesture } from '@/hooks/useGesture';

interface PopupButtonProps {
  showTooltip: boolean;
  tooltipText: string;
  disabled?: boolean;
  Icon: React.ElementType;
  onClick: () => void;
  onSwipeUp?: () => void;   // 上滑回调
  onSwipeDown?: () => void; // 下滑回调
}

const PopupButton: React.FC<PopupButtonProps> = ({
  showTooltip,
  tooltipText,
  disabled,
  Icon,
  onClick,
  onSwipeUp,
  onSwipeDown,
}) => {
  const [buttonClicked, setButtonClicked] = useState(false);
  
  // 使用手势 Hook（仅当有滑动回调时启用）
  const hasGesture = onSwipeUp || onSwipeDown;
  const gestureHandlers = useGesture({
    onTap: () => {
      if (disabled) return;
      setButtonClicked(true);
      onClick();
    },
    onSwipeUp: () => {
      if (disabled || !onSwipeUp) return;
      setButtonClicked(true);
      onSwipeUp();
    },
    onSwipeDown: () => {
      if (disabled || !onSwipeDown) return;
      setButtonClicked(true);
      onSwipeDown();
    },
  });

  // 普通点击处理（无手势时使用）
  const handleClick = () => {
    if (disabled) return;
    setButtonClicked(true);
    onClick();
  };

  return (
    <div
      className='lg:tooltip lg:tooltip-bottom'
      data-tip={!buttonClicked && showTooltip ? tooltipText : null}
    >
      <button
        {...(hasGesture ? gestureHandlers : { onClick: handleClick })}
        className={clsx(
          'flex h-8 min-h-8 w-8 items-center justify-center p-0',
          disabled ? 'cursor-not-allowed opacity-50' : 'rounded-md hover:bg-gray-500',
        )}
        disabled={disabled}
        style={hasGesture ? gestureHandlers.style : undefined}
      >
        <Icon />
      </button>
    </div>
  );
};

export default PopupButton;
