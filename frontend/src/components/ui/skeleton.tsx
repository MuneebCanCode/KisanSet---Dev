import { cn } from "@/lib/utils"

function Skeleton({ className, shimmer, ...props }: React.ComponentProps<"div"> & { shimmer?: boolean }) {
  return (
    <div
      data-slot="skeleton"
      className={cn(
        "rounded-md bg-muted",
        shimmer ? "animate-shimmer bg-[length:200%_100%] bg-gradient-to-r from-muted via-muted-foreground/10 to-muted" : "animate-pulse",
        className
      )}
      {...props}
    />
  )
}

export { Skeleton }
