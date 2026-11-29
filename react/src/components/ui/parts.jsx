// shadcn-style parts: Radix supplies the behaviour (keyboard, focus, roles), the classes below supply ClearReply's look.
import * as React from 'react';
import * as TabsP from '@radix-ui/react-tabs';
import * as ScrollP from '@radix-ui/react-scroll-area';
import * as TipP from '@radix-ui/react-tooltip';
import * as FoldP from '@radix-ui/react-collapsible';
import { Slot } from '@radix-ui/react-slot';
import { cva } from 'class-variance-authority';
import { clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

export const cn = (...a) => twMerge(clsx(a));

const button = cva(
  'tap inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-semibold transition-[background,transform,box-shadow] duration-150 active:scale-[.97] disabled:opacity-45 disabled:pointer-events-none',
  {
    variants: {
      variant: {
        primary: 'bg-night text-white hover:bg-[#2a2a2a] shadow-[0_1px_0_rgba(0,0,0,.2)]',
        outline: 'border border-edge bg-card text-ink hover:bg-soft',
        ghost: 'text-mute hover:bg-soft hover:text-ink',
      },
      size: { md: 'h-10 px-4', sm: 'h-8 px-3', icon: 'h-10 w-10' },
    },
    defaultVariants: { variant: 'outline', size: 'md' },
  },
);
export const Button = React.forwardRef(({ className, variant, size, asChild, ...p }, ref) => {
  const C = asChild ? Slot : 'button';
  return <C ref={ref} className={cn(button({ variant, size }), className)} {...p} />;
});

const badge = cva('inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-sm font-medium whitespace-nowrap', {
  variants: { tone: { plain: 'bg-soft text-mute', low: 'bg-okbg text-ok', medium: 'bg-warnbg text-warn', high: 'bg-badbg font-semibold text-bad', gold: 'border border-gold bg-[#fffaf0] text-goldink' } },
  defaultVariants: { tone: 'plain' },
});
export const Badge = ({ className, tone, ...p }) => <span className={cn(badge({ tone }), className)} {...p} />;

export const Tabs = TabsP.Root;
export const TabsList = ({ className, ...p }) => <TabsP.List className={cn('flex gap-6 border-b border-line px-6', className)} {...p} />;
export const TabsTrigger = ({ className, ...p }) => (
  <TabsP.Trigger className={cn('tap in-frame relative -mb-px h-11 rounded-t-md border-b-[3px] focus-visible:bg-soft focus-visible:text-ink border-transparent text-sm text-faint transition-colors hover:text-ink data-[state=active]:font-semibold data-[state=active]:text-ink', className)} {...p} />
);
export const TabsContent = ({ className, ...p }) => <TabsP.Content className={cn('rise outline-none', className)} {...p} />;

export const ScrollArea = ({ className, children, ...p }) => (
  <ScrollP.Root className={cn('overflow-hidden', className)} {...p}>
    <ScrollP.Viewport className="h-full w-full [&>div]:!block">{children}</ScrollP.Viewport>
    <ScrollP.Scrollbar orientation="vertical" className="flex w-2 touch-none select-none p-0.5">
      <ScrollP.Thumb className="flex-1 rounded-full bg-edge" />
    </ScrollP.Scrollbar>
  </ScrollP.Root>
);

export const TooltipProvider = TipP.Provider;
export const Tip = ({ label, children }) => (
  <TipP.Root>
    <TipP.Trigger asChild>{children}</TipP.Trigger>
    <TipP.Portal>
      <TipP.Content sideOffset={6} className="z-50 max-w-72 rounded-md bg-night px-3 py-2 text-sm leading-relaxed text-white shadow-lg">
        {label}
        <TipP.Arrow className="fill-night" />
      </TipP.Content>
    </TipP.Portal>
  </TipP.Root>
);

export const Fold = FoldP.Root;
export const FoldTrigger = FoldP.Trigger;
export const FoldContent = ({ className, ...p }) => <FoldP.Content className={cn('fold', className)} {...p} />;

export const Card = ({ className, ...p }) => <section className={cn('rounded-lg border border-line bg-card p-4', className)} {...p} />;
