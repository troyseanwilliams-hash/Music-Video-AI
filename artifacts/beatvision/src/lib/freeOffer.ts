// Marketing copy for the registration offer. Keep this aligned with auth,
// editorCost, creditCost, and music entitlements on the API.
export const FREE_OFFER = {
  trialDays: 7,
  startingGenerationCredits: 150,
  trialLyricExports: 0,
  trialAutoSyncs: 0,
  postTrialMonthlyMontageExports: 10,
  postTrialMontageOverageCredits: 15,
} as const;

export const FREE_OFFER_COPY = {
  headline: "Get 150 free credits when you create your account.",
  short: "Get 150 free credits when you create your account.",
  example: "That's about 21 AI images, or a short video clip plus a few images.",
  expiry: "Welcome credits last for your 7-day trial.",
  videoExample: "The clip-plus-images example uses a 5-second 720p clip.",
  music: "Music, AI images, video and voiceovers use credits.",
  trialExtras: "Clean Creator Studio exports are free during the trial. Karaoke lyric-burn exports and Auto-sync aligns use credits.",
  afterTrial: "After the trial, you get 10 free Creator Studio exports a month, then 15 credits each.",
  credits: "Creator Studio keeps working even when you run out of credits.",
  paid: "No card needed to sign up. Paid plans are charged at checkout.",
  referral: "Your invitation code will be applied when you sign up.",
} as const;

export const freeOfferTerms = [
  FREE_OFFER_COPY.short,
  FREE_OFFER_COPY.example,
  FREE_OFFER_COPY.expiry,
  FREE_OFFER_COPY.videoExample,
  FREE_OFFER_COPY.music,
  FREE_OFFER_COPY.trialExtras,
  FREE_OFFER_COPY.afterTrial,
  FREE_OFFER_COPY.credits,
  FREE_OFFER_COPY.paid,
].join(" ");