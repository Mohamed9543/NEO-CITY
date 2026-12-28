import { Tooltip as T } from 'radix-ui';

export const TooltipProvider = ({ children }) => <T.Provider delayDuration={350} skipDelayDuration={200}>{children}</T.Provider>;

export function Tooltip({ content, side = 'bottom', children }) {
  return (
    <T.Root>
      <T.Trigger asChild>{children}</T.Trigger>
      <T.Portal>
        <T.Content side={side} sideOffset={6} collisionPadding={8} className="z-60 max-w-64 animate-fade rounded-sm border border-line-strong bg-raised px-2 py-1 text-xs text-text shadow-pop">{content}</T.Content>
      </T.Portal>
    </T.Root>
  );
}
