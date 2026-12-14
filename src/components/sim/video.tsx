"use client";

import { useState } from "react";

function embedUrl(url: string) {
  try {
    const u = new URL(url);
    if (u.hostname.includes("youtu.be")) return `https://www.youtube-nocookie.com/embed/${u.pathname.slice(1)}`;
    if (u.hostname.includes("youtube.com")) {
      const id = u.searchParams.get("v") ?? u.pathname.split("/").pop();
      return id ? `https://www.youtube-nocookie.com/embed/${id}` : null;
    }
    if (u.hostname.includes("vimeo.com")) {
      const id = u.pathname.split("/").filter(Boolean).pop();
      return id ? `https://player.vimeo.com/video/${id}` : null;
    }
  } catch {}
  return null;
}

/** Video loads only when asked for, to save data on slow or metered connections. */
export function Video({ url }: { url: string }) {
  const [show, setShow] = useState(false);
  const embed = embedUrl(url);
  if (show && embed) {
    return (
      <div className="aspect-video w-full overflow-hidden rounded-md bg-ink">
        <iframe src={embed} title="Briefing video" className="h-full w-full" allow="encrypted-media; picture-in-picture" allowFullScreen loading="lazy" />
      </div>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-md border border-line bg-paper p-3 text-sm">
      <span aria-hidden>▶</span>
      <span className="flex-1">There&rsquo;s a briefing video. It uses mobile data.</span>
      {embed && <button type="button" onClick={() => setShow(true)} className="btn-secondary py-1.5">Play here</button>}
      <a href={url} target="_blank" rel="noopener noreferrer" className="btn-ghost py-1.5">Open link</a>
    </div>
  );
}
