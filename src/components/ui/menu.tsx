"use client";

import { DropdownMenu as M } from "radix-ui";
import { cn } from "@/lib/utils";

export function Menu({ trigger, children, align = "end" }: { trigger: React.ReactNode; children: React.ReactNode; align?: "start" | "end" }) {
  return (
    <M.Root modal={false}>
      <M.Trigger asChild>{trigger}</M.Trigger>
      <M.Portal>
        <M.Content align={align} sideOffset={6} className="z-50 min-w-48 animate-in rounded-xl border bg-raised p-1.5 shadow-pop">{children}</M.Content>
      </M.Portal>
    </M.Root>
  );
}
export const MenuItem = ({ className, danger, ...p }: React.ComponentProps<typeof M.Item> & { danger?: boolean }) => (
  <M.Item className={cn("flex cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm outline-none data-highlighted:bg-hover [&_svg]:size-4 [&_svg]:text-muted", danger && "text-bad-ink [&_svg]:text-bad-ink", className)} {...p} />
);
export const MenuLine = () => <M.Separator className="my-1.5 h-px bg-line" />;
export const MenuLabel = (p: { children: React.ReactNode }) => <M.Label className="px-2.5 py-1.5 text-[13px] text-muted">{p.children}</M.Label>;
