import * as React from "react";
import { LocaleLink as Link } from "@/components/layout/locale-link";
import type { LinkProps } from "next/link";
import { cn } from "@/lib/utils";

type Variant = "primary" | "secondary" | "ghost" | "outline";
type Size = "sm" | "md" | "lg" | "icon";

const variantStyles: Record<Variant, string> = {
  primary:
    "bg-brand-gold text-brand-emeraldDeep hover:bg-brand-goldSoft disabled:opacity-50",
  // The fill and the text are written as literal colours, not theme utilities. On
  // /en/hadith and /hadith the `bg-brand-emerald` utility resolved to nothing, so the
  // «Go to search» anchor painted cream on the page's near-white paper: measured
  // rgb(246,240,231) on rgb(251,247,239), 1.06:1 against a 4.5:1 floor. `on-dark` was
  // the second half of the same bug: it asks for cream text without owning a surface.
  // #0E4B45 on #F6F0E5 measures 8.8:1, and a literal cannot be remapped by a
  // page-wide rule or dropped from the generated utilities.
  secondary:
    "bg-[#0E4B45] text-[#F6F0E5] border border-brand-gold/50 hover:bg-[#072E2A] disabled:opacity-50",
  ghost:
    "text-brand-gold hover:bg-brand-gold/10 disabled:opacity-100 disabled:text-brand-cream/60",
  outline:
    "border border-brand-gold/50 text-brand-gold hover:bg-brand-gold/10 disabled:opacity-100 disabled:border-brand-gold/25 disabled:text-brand-cream/60",
};

const sizeStyles: Record<Size, string> = {
  sm: "px-3 py-1.5 text-xs",
  md: "px-5 py-2.5 text-sm",
  lg: "px-6 py-3 text-base",
  icon: "h-10 w-10 p-0",
};

const baseStyles =
  "inline-flex items-center justify-center rounded-xl font-semibold transition disabled:pointer-events-none";

type CommonButtonProps = {
  variant?: Variant;
  size?: Size;
};

type ButtonAsButtonProps = CommonButtonProps &
  React.ButtonHTMLAttributes<HTMLButtonElement> & {
    href?: never;
  };

type ButtonAsLinkProps = CommonButtonProps &
  Omit<
    React.AnchorHTMLAttributes<HTMLAnchorElement>,
    keyof LinkProps | "href"
  > &
  Pick<LinkProps, "href" | "replace" | "scroll" | "prefetch" | "locale">;

export type ButtonProps = ButtonAsButtonProps | ButtonAsLinkProps;

function isExternalHref(href: LinkProps["href"]): href is string {
  return typeof href === "string" && /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(href);
}

export function Button({
  variant = "primary",
  size = "md",
  className,
  ...props
}: ButtonProps) {
  const classes = cn(
    baseStyles,
    variantStyles[variant],
    sizeStyles[size],
    className
  );

  if ("href" in props && props.href !== undefined) {
    const {
      href,
      replace,
      scroll,
      prefetch,
      locale,
      children,
      ...anchorProps
    } = props;

    if (isExternalHref(href)) {
      return (
        <a href={href} className={classes} {...anchorProps}>
          {children}
        </a>
      );
    }

    return (
      <Link
        href={href}
        replace={replace}
        scroll={scroll}
        prefetch={prefetch}
        locale={locale}
        className={classes}
        {...anchorProps}
      >
        {children}
      </Link>
    );
  }

  return <button className={classes} {...props} />;
}
