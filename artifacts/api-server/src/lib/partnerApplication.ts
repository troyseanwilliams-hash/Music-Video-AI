import { z } from "zod";

// Applications to the YouTube Partner program on /partners.

export const PARTNER_CHANNEL_URL = /^https:\/\/(?:www\.|m\.)?youtube\.com\/(?:@[\w.-]{2,60}|channel\/UC[\w-]{10,40}|c\/[\w.-]{2,60}|user\/[\w.-]{2,60})\/?$/i;

/** Channels need at least this many subscribers; every application is reviewed. */
export const PARTNER_MIN_SUBSCRIBERS = 1000;
export const PARTNER_SUBSCRIBER_RANGES = ["1,000–10,000", "10,000–100,000", "100,000–1 million", "Over 1 million"] as const;

export const PartnerApplicationBody = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().trim().email().max(200),
  channelUrl: z.string().trim().max(200).regex(PARTNER_CHANNEL_URL, "Enter your YouTube channel link, like https://www.youtube.com/@yourchannel"),
  subscribers: z.enum(PARTNER_SUBSCRIBER_RANGES, { message: "Choose your subscriber count. Channels need at least 1,000 subscribers." }),
  niche: z.string().trim().max(120).optional().default(""),
  message: z.string().trim().max(2000).optional().default(""),
  /** Spam trap: hidden field people never fill in. */
  website: z.string().max(200).optional().default(""),
});

/** Allows a few applications per address per hour. */
export function createApplyLimiter(maxPerHour = 3, now: () => number = Date.now) {
  const hits = new Map<string, number[]>();
  return (key: string): boolean => {
    const t = now();
    const recent = (hits.get(key) ?? []).filter((x) => t - x < 3_600_000);
    if (recent.length >= maxPerHour) {
      hits.set(key, recent);
      return false;
    }
    recent.push(t);
    hits.set(key, recent);
    if (hits.size > 5000) hits.delete(hits.keys().next().value!);
    return true;
  };
}
