import * as React from "react";

import { cn } from "@/lib/utils";

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "default" | "secondary" | "destructive" | "outline" | "ghost" | "link";
  size?: "default" | "sm" | "lg" | "xl";
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = "default", size = "default", ...props }, ref) => (
    <button
      className={cn(
        "inline-flex items-center justify-center rounded-md text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:opacity-50 disabled:pointer-events-none ring-offset-background",
        {
          "bg-white text-gray-900 hover:bg-gray-100": variant === "default",
          "bg-gray-800 text-white hover:bg-gray-700": variant === "secondary",
          "bg-red-600 text-white hover:bg-red-700": variant === "destructive",
          "bg-transparent border border-gray-600 text-white hover:bg-gray-800": variant === "outline",
          "bg-transparent text-white hover:bg-gray-800": variant === "ghost",
          "bg-transparent text-white underline hover:no-underline": variant === "link",
        },
        {
          "h-10 px-6 py-2": size === "default",
          "h-9 rounded-md px-4": size === "sm",
          "h-11 rounded-md px-8": size === "lg",
          "h-12 rounded-md px-10": size === "xl",
        },
        className
      )}
      ref={ref}
      {...props}
    />
  )
);
Button.displayName = "Button";

export { Button };