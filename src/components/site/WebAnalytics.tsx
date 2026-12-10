'use client';

import { Analytics, type BeforeSendEvent } from '@vercel/analytics/next';
import { cleanAnalyticsUrl } from '@/lib/analytics';

/** Takes codes and personal query values out of the address before a visit is counted. */
function beforeSend(event: BeforeSendEvent): BeforeSendEvent {
  return { ...event, url: cleanAnalyticsUrl(event.url) };
}

/**
 * Counts page visits with Vercel Web Analytics (owner, 2026-12-10). No cookies. The root layout only adds it on Vercel
 * (the live site and previews), so nothing is loaded or sent when the site runs on a computer or in the tests.
 */
export function WebAnalytics() {
  return <Analytics beforeSend={beforeSend} />;
}
