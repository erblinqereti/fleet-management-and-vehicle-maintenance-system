import { cva, type VariantProps } from "class-variance-authority";
import { Slot } from "radix-ui";
import { cn } from "@/lib/utils";

export const buttonVariants = cva(
  "inline-flex shrink-0 items-center justify-center gap-2 rounded-lg font-medium whitespace-nowrap transition-colors select-none disabled:opacity-55 [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        primary: "bg-primary text-white hover:bg-primary-hover",
        secondary: "border border-line-strong bg-card text-ink hover:bg-hover",
        ghost: "text-muted hover:bg-hover hover:text-ink",
        danger: "bg-bad text-white hover:opacity-90",
      },
      size: { md: "h-10 px-4 md:h-9 md:px-3.5", sm: "h-9 px-3 text-[13px] md:h-8 md:px-2.5", lg: "h-12 px-5 text-base", icon: "size-10 md:size-9" },
    },
    defaultVariants: { variant: "primary", size: "md" },
  },
);
type Props = React.ComponentProps<"button"> & VariantProps<typeof buttonVariants> & { asChild?: boolean };

export function Button({ className, variant, size, asChild, type = "button", ...props }: Props) {
  const Comp = asChild ? Slot.Root : "button";
  return <Comp {...(asChild ? {} : { type })} className={cn(buttonVariants({ variant, size }), className)} {...props} />;
}
