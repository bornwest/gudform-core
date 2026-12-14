"use client";

import { useEffect, useState } from "react";

import { cn, contrastColor } from "@/lib/utils";
import {
  type ScreenFormat,
  screenDescriptionClassName,
  screenTitleClassName,
} from "@/lib/screen-format";
import { FormattedText } from "@/components/form-renderer/formatted-text";
import { FormThemeWrapper } from "@/components/form-renderer/form-theme-wrapper";

/**
 * Shown instead of the form when this browser (or, on private forms, this
 * person) already responded to a "One response per browser" form. Laid out
 * like the form's welcome screen (same image, background and text
 * formatting) so it still looks like the form, just without the Start
 * button. The sign-in screens of private forms reuse it, with their buttons
 * as children.
 */
export function AlreadyResponded({
  title,
  message,
  format,
  backgroundColor,
  themeMode,
  children,
}: {
  title: string;
  message: string;
  /** The welcome screen's format, so image and text styling match it. */
  format: ScreenFormat;
  backgroundColor: string;
  themeMode: "LIGHT" | "DARK" | "SYSTEM";
  /** Shown under the message, e.g. sign-in buttons. */
  children?: React.ReactNode;
}) {
  // Same background rules as the form renderer: a SYSTEM-themed form with the
  // default white background follows the OS preference.
  const [systemDark, setSystemDark] = useState(false);
  useEffect(() => {
    if (themeMode !== "SYSTEM") return;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    setSystemDark(mq.matches);
    const handler = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mq.addEventListener("change", handler);
    return () => mq.removeEventListener("change", handler);
  }, [themeMode]);

  const isDark = themeMode === "DARK" || (themeMode === "SYSTEM" && systemDark);
  const defaultBg = backgroundColor || "#ffffff";
  const isDefaultWhiteBg =
    defaultBg.toLowerCase() === "#ffffff" || defaultBg.toLowerCase() === "#fff";
  const bgColor = isDark && isDefaultWhiteBg ? "#0f172a" : defaultBg;
  const bgIsDark = contrastColor(bgColor) === "white";
  const textColor = bgIsDark ? "text-gray-100" : "text-gray-900";
  const mutedColor = bgIsDark ? "text-gray-400" : "text-gray-500";

  const content = (
    <div
      className={cn(
        "flex flex-col",
        format.align === "center"
          ? "items-center justify-center text-center"
          : "items-start text-left",
      )}
    >
      <FormattedText
        as="h1"
        text={title}
        className={cn(
          screenTitleClassName(format),
          !format.titleColor && textColor,
          "leading-tight tracking-tight",
        )}
        style={format.titleColor ? { color: format.titleColor } : undefined}
      />
      <FormattedText
        as="div"
        text={message}
        className={cn(
          "mt-6 max-w-2xl leading-relaxed",
          screenDescriptionClassName(format),
          !format.descriptionColor && mutedColor,
        )}
        style={
          format.descriptionColor
            ? { color: format.descriptionColor }
            : undefined
        }
      />
      {children && <div className="mt-8">{children}</div>}
    </div>
  );

  return (
    <FormThemeWrapper bgColor={bgColor}>
      <div
        className={cn("flex min-h-screen flex-col", textColor)}
        style={{ backgroundColor: bgColor }}
      >
        <main className="flex flex-1 items-center justify-center px-6 py-20 sm:px-8">
          <div
            className={cn(
              "flex w-full items-center justify-center",
              format.image ? "max-w-4xl" : "max-w-2xl",
            )}
          >
            {format.image ? (
              <div
                className={cn(
                  "flex w-full flex-col items-start gap-10 md:items-center md:gap-16",
                  // Mirrors the welcome screen: the image sits on the other side.
                  format.imagePosition === "right"
                    ? "md:flex-row"
                    : "md:flex-row-reverse",
                )}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={format.image}
                  alt=""
                  width={300}
                  height={300}
                  className="aspect-square w-[300px] max-w-full shrink-0 rounded-xl object-cover"
                />
                <div className="min-w-0 flex-1">{content}</div>
              </div>
            ) : (
              content
            )}
          </div>
        </main>
      </div>
    </FormThemeWrapper>
  );
}
