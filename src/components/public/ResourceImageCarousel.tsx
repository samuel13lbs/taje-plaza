"use client";

import { useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Building2 } from "lucide-react";
import { cn } from "@/lib/utils";

interface ResourceImageCarouselProps {
  images: string[];
  alt: string;
  className?: string;
  priority?: boolean;
  children?: React.ReactNode;
}

export function ResourceImageCarousel({
  images,
  alt,
  className,
  priority = false,
  children,
}: ResourceImageCarouselProps) {
  const validImages = (images || []).filter(Boolean);
  const [activeIndex, setActiveIndex] = useState(0);
  const touchStartX = useRef<number | null>(null);

  const safeIndex =
    validImages.length > 0 ? activeIndex % validImages.length : 0;

  function goToPrev(e?: React.MouseEvent) {
    e?.stopPropagation();
    if (validImages.length <= 1) return;
    setActiveIndex(
      (prev) => (prev - 1 + validImages.length) % validImages.length
    );
  }

  function goToNext(e?: React.MouseEvent) {
    e?.stopPropagation();
    if (validImages.length <= 1) return;
    setActiveIndex((prev) => (prev + 1) % validImages.length);
  }

  function handleTouchStart(e: React.TouchEvent) {
    if (validImages.length <= 1) return;
    touchStartX.current = e.touches[0]?.clientX ?? null;
  }

  function handleTouchEnd(e: React.TouchEvent) {
    if (touchStartX.current === null || validImages.length <= 1) return;
    const endX = e.changedTouches[0]?.clientX ?? touchStartX.current;
    const delta = endX - touchStartX.current;
    touchStartX.current = null;

    if (Math.abs(delta) < 35) return;
    if (delta < 0) {
      setActiveIndex((prev) => (prev + 1) % validImages.length);
    } else {
      setActiveIndex(
        (prev) => (prev - 1 + validImages.length) % validImages.length
      );
    }
  }

  return (
    <div
      className={cn("relative bg-slate-900 overflow-hidden select-none", className)}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
    >
      {validImages.length > 0 ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={validImages[safeIndex]}
          alt={
            validImages.length > 1
              ? `${alt} — photo ${safeIndex + 1} sur ${validImages.length}`
              : alt
          }
          loading={priority ? "eager" : "lazy"}
          decoding="async"
          className="w-full h-full object-cover transition-opacity duration-300"
        />
      ) : (
        <div className="w-full h-full flex items-center justify-center text-slate-600">
          <Building2 className="w-12 h-12" />
        </div>
      )}

      {children}

      {validImages.length > 1 && (
        <>
          <button
            type="button"
            onClick={goToPrev}
            aria-label="Photo précédente"
            className="absolute left-2.5 top-1/2 -translate-y-1/2 min-w-[36px] min-h-[36px] rounded-full bg-slate-950/70 hover:bg-slate-950/90 text-white flex items-center justify-center backdrop-blur-sm transition-colors"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={goToNext}
            aria-label="Photo suivante"
            className="absolute right-2.5 top-1/2 -translate-y-1/2 min-w-[36px] min-h-[36px] rounded-full bg-slate-950/70 hover:bg-slate-950/90 text-white flex items-center justify-center backdrop-blur-sm transition-colors"
          >
            <ChevronRight className="w-4 h-4" />
          </button>

          <div className="absolute bottom-3 inset-x-0 flex items-center justify-center gap-1.5 px-3">
            {validImages.map((_, idx) => (
              <button
                key={idx}
                type="button"
                aria-label={`Afficher photo ${idx + 1}`}
                onClick={() => setActiveIndex(idx)}
                className={cn(
                  "h-2 rounded-full transition-all",
                  idx === safeIndex
                    ? "w-6 bg-amber-400"
                    : "w-2 bg-white/60 hover:bg-white/90"
                )}
              />
            ))}
          </div>
        </>
      )}
    </div>
  );
}
