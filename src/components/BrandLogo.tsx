import React from "react";
import { Link } from "react-router";
import { ShieldCheck } from "lucide-react";
import { useSiteConfig } from "../lib/SiteConfigContext";
import { cn } from "../lib/utils";

interface BrandLogoProps {
  className?: string;
  showTagline?: boolean;
  size?: "sm" | "md" | "lg";
  inverted?: boolean;
}

export function BrandLogo({
  className,
  showTagline = false,
  size = "md",
  inverted = false,
}: BrandLogoProps) {
  const { siteConfig } = useSiteConfig();
  const { global, theme } = siteConfig;

  return (
    <Link
      to="/"
      className={cn("flex items-center gap-2.5 group shrink-0", className)}
    >
      {global.logoUrl ? (
        <img
          src={global.logoUrl}
          alt={global.siteName || "Brand Logo"}
          className={cn(
            "object-contain rounded-lg transition-transform group-hover:scale-105 shrink-0",
            size === "sm"
              ? "h-7 max-w-[120px]"
              : size === "lg"
              ? "h-10 max-w-[200px]"
              : "h-8 max-w-[160px]"
          )}
        />
      ) : (
        <div
          className={cn(
            "rounded-xl flex items-center justify-center shadow-xs transition-transform group-hover:scale-105 shrink-0",
            size === "sm" ? "w-7 h-7" : size === "lg" ? "w-10 h-10" : "w-8 h-8"
          )}
          style={{
            backgroundColor: theme.brandPrimary,
            color: theme.brandPrimaryText,
          }}
        >
          <ShieldCheck
            className={cn(
              size === "sm" ? "h-4 w-4" : size === "lg" ? "h-6 w-6" : "h-5 w-5"
            )}
          />
        </div>
      )}

      <div className="flex flex-col min-w-0">
        <span
          className={cn(
            "font-extrabold tracking-tight leading-none whitespace-nowrap shrink-0 transition-opacity group-hover:opacity-85",
            size === "sm" ? "text-base" : size === "lg" ? "text-2xl" : "text-xl"
          )}
          style={{
            color: inverted ? "#FFFFFF" : theme.headerText,
          }}
        >
          {global.siteName || "PawShield"}
        </span>
        {showTagline && global.tagline && (
          <span
            className="text-[11px] font-medium tracking-wide mt-0.5 whitespace-nowrap"
            style={{
              color: inverted ? "rgba(255,255,255,0.78)" : theme.textMuted,
            }}
          >
            {global.tagline}
          </span>
        )}
      </div>
    </Link>
  );
}
