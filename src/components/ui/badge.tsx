import * as React from "react"
import { cn } from "@/lib/utils"

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: "default" | "secondary" | "destructive" | "outline"
}

function Badge({ className, variant = "default", ...props }: BadgeProps) {
  const variants = {
    default: "border-transparent bg-brand-gold text-brand-emeraldDeep",
    // `on-dark` keeps the cream text cream: the fill is deep green in both trees, and
    // without it the paper theme turned the label to ink on that fill (1.68:1, measured
    // on the story category pill at 12px).
    secondary: "border-transparent bg-brand-emerald text-brand-cream on-dark",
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
