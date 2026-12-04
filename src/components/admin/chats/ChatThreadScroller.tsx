"use client";

import { useEffect, useLayoutEffect, useRef, type ReactNode } from "react";

// Scroll container for a chat thread that behaves like WhatsApp: it opens at
// the newest message and stays pinned to the bottom as new messages arrive or
// media finishes loading — unless the user has scrolled up to read history.
const stickThresholdPx = 120;

export function ChatThreadScroller({
  children,
  className
}: {
  children: ReactNode;
  className?: string;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const stickToBottom = useRef(true);

  useLayoutEffect(() => {
    const element = scrollRef.current;
    if (element && stickToBottom.current) {
      element.scrollTop = element.scrollHeight;
    }
  });

  // Images/audio/video change the content height after first paint.
  useEffect(() => {
    const element = scrollRef.current;
    const content = contentRef.current;
    if (!element || !content || typeof ResizeObserver === "undefined") {
      return;
    }
    const observer = new ResizeObserver(() => {
      if (stickToBottom.current) {
        element.scrollTop = element.scrollHeight;
      }
    });
    observer.observe(content);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      className={className}
      onScroll={(event) => {
        const element = event.currentTarget;
        stickToBottom.current =
          element.scrollHeight - element.scrollTop - element.clientHeight <
          stickThresholdPx;
      }}
      ref={scrollRef}
    >
      <div ref={contentRef}>{children}</div>
    </div>
  );
}
