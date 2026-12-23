import { Check } from "lucide-react"
import * as React from "react"

import { cn } from "@/shared/utils/cn"

/**
 * 네이티브 체크박스를 감싼 20px 체크박스. 폼 라이브러리의 register와 그대로 쓰인다.
 * 줄 전체를 누를 수 있게 하려면 바깥을 <label>로 감싼다.
 */
const Checkbox = React.forwardRef<HTMLInputElement, Omit<React.InputHTMLAttributes<HTMLInputElement>, "type">>(
  ({ className, ...props }, ref) => (
    <span className={cn("relative mt-0.5 inline-flex size-5 shrink-0", className)}>
      <input
        ref={ref}
        type="checkbox"
        className="peer absolute inset-0 size-full cursor-pointer appearance-none rounded border-[1.5px] border-muted-foreground bg-transparent transition-colors checked:border-primary checked:bg-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-not-allowed disabled:opacity-50"
        {...props}
      />
      <Check
        aria-hidden
        strokeWidth={3}
        className="pointer-events-none absolute inset-0 m-auto size-3.5 text-primary-foreground opacity-0 peer-checked:opacity-100"
      />
    </span>
  )
)
Checkbox.displayName = "Checkbox"

export { Checkbox }
