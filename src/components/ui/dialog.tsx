"use client";

import { X } from "lucide-react";
import { Dialog as D } from "radix-ui";
import { cn } from "@/lib/utils";
import { useI18n } from "../i18n";

export function Dialog({ trigger, title, description, open, onOpenChange, children, wide }: {
  trigger?: React.ReactNode; title: string; description?: React.ReactNode; open?: boolean; onOpenChange?: (o: boolean) => void; children: React.ReactNode; wide?: boolean;
}) {
  const { t } = useI18n();
  return (
    <D.Root open={open} onOpenChange={onOpenChange}>
      {trigger && <D.Trigger asChild>{trigger}</D.Trigger>}
      <D.Portal>
        <D.Overlay className="fixed inset-0 z-50 animate-fade bg-[#0a1836]/45" />
        <D.Content {...(description ? {} : { "aria-describedby": undefined })}
          className={cn("fixed inset-x-0 bottom-0 z-50 max-h-[92dvh] animate-in overflow-y-auto rounded-t-2xl bg-raised p-5 shadow-pop sm:inset-auto sm:top-1/2 sm:left-1/2 sm:w-[calc(100%-2rem)] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-2xl sm:p-6", wide ? "sm:max-w-2xl" : "sm:max-w-md")}>
          <div className="mb-4 flex items-start justify-between gap-4">
            <div>
              <D.Title className="text-lg font-semibold text-navy">{title}</D.Title>
              {description && <D.Description className="mt-1 text-sm text-muted">{description}</D.Description>}
            </div>
            <D.Close className="-mt-1 -mr-2 rounded-lg p-2 text-muted hover:bg-hover hover:text-ink" aria-label={t("Close")}><X className="size-4" /></D.Close>
          </div>
          {children}
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}
