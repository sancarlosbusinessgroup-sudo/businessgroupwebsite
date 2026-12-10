'use client';

import { youTubeEmbedUrl, youTubeIdFor } from '@/lib/video-guides';

/** One guide video. Starting it pauses any other video on the page, so only one plays at a time. */
export function GuideVideo({
  file,
  title,
  preload = 'none',
  folder = 'members-guide',
}: {
  file: string;
  title: string;
  preload?: 'none' | 'metadata';
  /** `members-guide` (Support → Video Guides) or `admins-guide` (Admin → Admin Video Guides). */
  folder?: 'members-guide' | 'admins-guide';
}) {
  // YouTube switch-over (owner, 2026-12-10): a video with a YouTube id plays from YouTube; the rest from the site.
  const yt = youTubeIdFor(folder, file);
  if (yt) {
    return (
      <iframe
        className="bg-band block aspect-video w-full rounded-xl border-0"
        src={youTubeEmbedUrl(yt)}
        title={`Video: ${title}`}
        loading={preload === 'none' ? 'lazy' : 'eager'}
        allow="accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
        referrerPolicy="strict-origin-when-cross-origin"
        allowFullScreen
      />
    );
  }
  const base = `/videos/${folder}/${file}`;
  return (
    <video
      className="bg-band block aspect-video w-full rounded-xl"
      controls
      playsInline
      preload={preload}
      poster={`${base}.webp`}
      aria-label={`Video: ${title}`}
      onPlay={(e) => {
        document.querySelectorAll('video').forEach((v) => {
          if (v !== e.currentTarget && !v.paused) v.pause();
        });
      }}
    >
      <source src={`${base}.mp4`} type="video/mp4" />
      Your browser can&apos;t play this video. <a href={`${base}.mp4`}>Download it</a> instead.
    </video>
  );
}
