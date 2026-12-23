import * as React from "react"
import { cn } from "@/lib/utils"

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: "default" | "secondary" | "destructive" | "outline"
}

function Badge({ className, variant = "default", ...props }: BadgeProps) {
  const variants = {
    default: "border-transparent bg-brand-gold text-brand-emeraldDeep",
    // Literal colours, for the same reason as the button: `bg-brand-emerald` resolved to
    // nothing on the paper tree, so a pill carrying it painted cream on near-white. #0E4B45
    // on #F6F0E5 measures 8.8:1.
    secondary: "border-transparent bg-[#0E4B45] text-[#F6F0E5]",
    destructive: "border-transparent bg-red-500 text-white",
    outline: "border-brand-gold/40 bg-brand-gold/10 text-brand-goldSoft",
  }

  return (
    <span
      className={cn(
        "inline-flex max-w-full items-center whitespace-normal break-words rounded-full border px-2.5 py-0.5 text-center text-xs font-semibold transition-colors focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2",
        variants[variant],
        className
      )}
      {...props}
    />
  )
}

export { Badge }
