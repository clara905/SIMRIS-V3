import React, { useState } from 'react'
import { ShieldAlert } from 'lucide-react'

interface BrandLogoProps {
  compact?: boolean
  className?: string
  showText?: boolean
}

export const BrandLogo: React.FC<BrandLogoProps> = ({
  compact = false,
  className = '',
  showText = true,
}) => {
  const [imgError, setImgError] = useState(false)

  return (
    <div className={`flex items-center gap-3 ${className}`}>
      {/* Logo container with delicate gold accent frame */}
      <div className="relative flex items-center justify-center rounded-xl p-1 bg-white border border-[#E5C96B]/60 shadow-xs">
        {!imgError ? (
          <img
            src="/images/logo-kemhan.png"
            alt="Logo Kemhan"
            onError={() => setImgError(true)}
            className={compact ? "h-8 w-8 object-contain" : "h-10 w-10 object-contain"}
          />
        ) : (
          <div className={`flex items-center justify-center rounded-lg bg-primary-soft text-primary ${compact ? "h-8 w-8" : "h-10 w-10"}`}>
            <ShieldAlert className={compact ? "h-5 w-5" : "h-6 w-6 text-primary"} />
          </div>
        )}
      </div>

      {showText && (
        <div className="flex flex-col">
          <div className="flex items-center gap-1.5">
            <span className="font-bold tracking-tight text-primary text-lg sm:text-xl leading-none">
              SIMRIS
            </span>
            <span className="h-1.5 w-1.5 rounded-full bg-accent" />
          </div>
          <span className="text-[11px] font-medium text-gray-500 uppercase tracking-wider">
            Pusdatin Kemhan RI
          </span>
        </div>
      )}
    </div>
  )
}
