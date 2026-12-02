import { metaInitiateCheckout, metaPurchase, metaStartCreation } from "@/lib/metaPixel";
import { useEffect, useMemo, useState } from "react";
import { Link } from "wouter";
import { Check, Copy, Film, Gift, Image as ImageIcon, Loader2, Mic, Music, PartyPopper, Scissors, Sparkles } from "lucide-react";
import { CANVAS_EXPORT_COST, GENERATED_IMAGE_CREDITS_PER_VISUAL, TEASER_PACK_COST } from "@/lib/creditPricing";
import { useSEO } from "@/hooks/useSEO";
import { useAuth } from "@/hooks/useAuth";
import { useToast } from "@/hooks/use-toast";
import { buildAuthUrl } from "@/lib/authIntent";
import { trackEvent } from "@/lib/analytics";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

// Mirrors api-server lib/giftPlans.ts (prices come from /api/gifts/options).
interface GiftLength { months: 1 | 3 | 12; priceCents: number; credits: number }
interface GiftOption { plan: "starter" | "pro"; name: string; monthlyCredits: number; lengths: GiftLength[] }
interface PaidGift { code: string; planName: string; months: number; credits: number; recipientEmail: string | null; buyerEmail: string | null }

// What a gift includes, and what the credits buy. Costs mirror the live pricing.
const GIFT_INCLUDES = [
  "Every credit for the whole gift, added the day they redeem it",
  "Every feature on the site: all plans include everything",
  "Watermark-free HD exports and their own watermark and brand kit",
  "Video cards without the aibeatsync.com tag",
  "Nothing renews and no card is needed. It simply ends when the gift is over.",
] as const;

const CREDIT_USES = [
  { icon: Film, title: "AI music videos", text: "Turn a song into a beat-synced video, or a script into a story video for YouTube. Priced per second by model and quality (up to 4K), shown before you create." },
  { icon: Music, title: "AI music", text: "Instrumentals and vocal songs for videos, podcasts or just for fun, about 5 to 10 credits a song." },
  { icon: ImageIcon, title: "AI images", text: `${GENERATED_IMAGE_CREDITS_PER_VISUAL} credits per image: thumbnails, scenes, cover art and photos for cards.` },
  { icon: Mic, title: "AI narration", text: "38 natural voices with subtitles timed to the voice, 11 credits per 1,000 characters." },
  { icon: Sparkles, title: "Video cards", text: "Holiday, birthday and Valentine's cards from their photos, read aloud in a warm voice or their own." },
  { icon: Scissors, title: "Creator Studio", text: `Edit with captions, presenter layouts and brand kit, with clean exports included. Extras like a TikTok/Shorts teaser pack (${TEASER_PACK_COST} credits) or a Spotify Canvas (${CANVAS_EXPORT_COST} credits) use credits.` },
] as const;

const money = (cents: number) => `$${(cents / 100).toFixed(cents % 100 ? 2 : 0)}`;
const monthsLabel = (m: number) => (m === 1 ? "1 month" : `${m} months`);

export default function GiftPage() {
  useSEO({
    title: "Gift an AIBeatSync Plan",
    description: "Give a creator 1, 3 or 12 months of AIBeatSync Starter or Pro. One payment, a gift code by email, and nothing renews.",
    canonical: "/gift",
  });
  const { isAuthenticated } = useAuth();
  const { toast } = useToast();
  const params = useMemo(() => new URLSearchParams(typeof window === "undefined" ? "" : window.location.search), []);
  const sessionId = params.get("session_id");

  const [options, setOptions] = useState<GiftOption[]>([]);
  const [plan, setPlan] = useState<"starter" | "pro">("pro");
  const [months, setMonths] = useState<1 | 3 | 12>(3);
  const [recipientEmail, setRecipientEmail] = useState("");
  const [fromName, setFromName] = useState("");
  const [message, setMessage] = useState("");
  const [buying, setBuying] = useState(false);

  const [paid, setPaid] = useState<PaidGift | null>(null);
  const [paidState, setPaidState] = useState<"loading" | "pending" | "done" | "error" | null>(sessionId ? "loading" : null);
  const [copied, setCopied] = useState(false);

  const [code, setCode] = useState(params.get("code") ?? "");
  const [redeeming, setRedeeming] = useState(false);
  const [redeemed, setRedeemed] = useState<{ label: string; credits: number; until: string; extended: boolean } | null>(null);

  useEffect(() => {
    fetch("/api/gifts/options").then((r) => (r.ok ? r.json() : null)).then((d) => d && setOptions(d.options)).catch(() => {});
    trackEvent("gift_page_opened", { from: sessionId ? "checkout" : params.get("code") ? "email" : "direct" });
  }, []);

  // After checkout: show the code. Payment can take a few seconds to settle.
  useEffect(() => {
    if (!sessionId) return;
    let tries = 0;
    let stop = false;
    const load = async () => {
      const r = await fetch(`/api/gifts/session/${encodeURIComponent(sessionId)}`).catch(() => null);
      const d = r?.ok ? await r.json() : null;
      if (stop) return;
      if (d?.paid) {
        setPaid(d);
        setPaidState("done");
        trackEvent("gift_purchased", { plan: d.planName, months: d.months });
        metaPurchase();
      } else if (d && !d.paid && tries++ < 10) {
        setPaidState("pending");
        setTimeout(load, 3000);
      } else {
        setPaidState("error");
      }
    };
    void load();
    return () => { stop = true; };
  }, [sessionId]);

  const chosen = options.find((o) => o.plan === plan)?.lengths.find((l) => l.months === months);

  async function buy() {
    metaStartCreation("card");
    setBuying(true);
    try {
      const res = await fetch("/api/gifts/checkout", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ plan, months, recipientEmail: recipientEmail.trim(), fromName: fromName.trim(), message: message.trim() }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok || !d.url) throw new Error(d.error || "Checkout could not start.");
      trackEvent("gift_checkout_started", { plan, months });
      metaInitiateCheckout(plan, chosen ? chosen.priceCents / 100 : undefined);
      window.location.href = d.url;
    } catch (err) {
      toast({ title: "Checkout didn't start", description: err instanceof Error ? err.message : "Please try again.", variant: "destructive" });
      setBuying(false);
    }
  }

  async function redeem() {
    setRedeeming(true);
    try {
      const res = await fetch("/api/gifts/redeem", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.error || "The code could not be redeemed.");
      setRedeemed(d);
      trackEvent("gift_redeemed", { label: d.label });
    } catch (err) {
      toast({ title: "Not redeemed", description: err instanceof Error ? err.message : "Please try again.", variant: "destructive" });
    } finally {
      setRedeeming(false);
    }
  }

  function copyCode() {
    if (!paid) return;
    void navigator.clipboard?.writeText(paid.code).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  }

  return (
    <div className="container mx-auto max-w-4xl px-4 py-10" data-testid="page-gift">
      <div className="mb-8 text-center">
        <Gift className="mx-auto mb-3 h-10 w-10 text-primary" />
        <h1 className="text-3xl font-extrabold tracking-tight md:text-4xl">Gift a plan to a creator</h1>
        <p className="mx-auto mt-2 max-w-2xl text-muted-foreground">
          Give 1, 3 or 12 months of Starter or Pro. You pay once and get a gift code. They get every credit up front, and nothing renews or charges them later.
        </p>
      </div>

      {sessionId && (
        <section className="mb-10 rounded-2xl border border-primary/40 bg-primary/10 p-6 text-center" data-testid="gift-paid">
          {paidState === "done" && paid ? (
            <>
              <PartyPopper className="mx-auto mb-2 h-8 w-8 text-primary" />
              <h2 className="text-xl font-bold">Thank you! Here's your gift code</h2>
              <p className="mt-1 text-sm text-muted-foreground">{paid.planName}, {monthsLabel(paid.months)} · {paid.credits.toLocaleString()} credits</p>
              <button type="button" onClick={copyCode} className="mx-auto mt-4 flex items-center gap-2 rounded-xl border-2 border-dashed border-primary px-5 py-3 font-mono text-xl font-bold tracking-widest" data-testid="text-gift-code">
                {paid.code} {copied ? <Check className="h-5 w-5 text-green-500" /> : <Copy className="h-5 w-5 opacity-70" />}
              </button>
              <p className="mt-3 text-sm text-muted-foreground">
                {paid.recipientEmail ? <>We're emailing it to {paid.recipientEmail}{paid.buyerEmail ? <> and a copy to {paid.buyerEmail}</> : null}. </> : paid.buyerEmail ? <>A copy is on its way to {paid.buyerEmail}. </> : null}
                They redeem it at aibeatsync.com/gift. Codes can take a minute to start working.
              </p>
              <p className="mt-3 text-sm">Make it extra special: <Link href="/holiday-card" className="font-semibold text-primary underline">send a video card</Link> with the code in your message.</p>
            </>
          ) : paidState === "error" ? (
            <p className="text-sm">We couldn't load your gift here, but if you paid, your code is on its way by email. Questions? Use Help at the bottom right.</p>
          ) : (
            <p className="flex items-center justify-center gap-2 text-sm"><Loader2 className="h-4 w-4 animate-spin" /> Confirming your payment…</p>
          )}
        </section>
      )}

      <div className="grid gap-8 md:grid-cols-[1fr_320px]">
        <section className="space-y-5 rounded-2xl border border-border/60 p-5" data-testid="gift-buy">
          <h2 className="text-lg font-bold">Buy a gift</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {options.map((o) => (
              <button key={o.plan} type="button" onClick={() => setPlan(o.plan)}
                className={`rounded-xl border p-4 text-left ${plan === o.plan ? "border-primary ring-2 ring-primary/40" : "border-border/60"}`}
                data-testid={`button-gift-plan-${o.plan}`}>
                <div className="font-semibold">{o.name}</div>
                <div className="text-xs text-muted-foreground">{o.monthlyCredits.toLocaleString()} credits a month</div>
              </button>
            ))}
          </div>
          <div className="grid grid-cols-3 gap-2">
            {(options.find((o) => o.plan === plan)?.lengths ?? []).map((l) => (
              <button key={l.months} type="button" onClick={() => setMonths(l.months)}
                className={`rounded-xl border p-3 text-center ${months === l.months ? "border-primary ring-2 ring-primary/40" : "border-border/60"}`}
                data-testid={`button-gift-months-${l.months}`}>
                <div className="text-sm font-semibold">{monthsLabel(l.months)}</div>
                <div className="text-lg font-bold">{money(l.priceCents)}</div>
                <div className="text-[11px] text-muted-foreground">{l.credits.toLocaleString()} credits{l.months === 12 ? " · 2 months free" : ""}</div>
              </button>
            ))}
          </div>
          <label className="block text-xs">Send it to (optional)
            <Input type="email" value={recipientEmail} maxLength={200} placeholder="their@email.com" onChange={(e) => setRecipientEmail(e.target.value)} data-testid="input-gift-recipient" />
            <span className="text-[11px] text-muted-foreground">We email them the code right after you pay. Leave blank to give it yourself.</span>
          </label>
          <label className="block text-xs">From
            <Input value={fromName} maxLength={60} placeholder="Your name" onChange={(e) => setFromName(e.target.value)} data-testid="input-gift-from" />
          </label>
          <label className="block text-xs">Message (optional)
            <Textarea value={message} maxLength={300} rows={3} placeholder="Happy holidays! Can't wait to see what you make." onChange={(e) => setMessage(e.target.value)} data-testid="input-gift-message" />
          </label>
          <Button size="lg" className="w-full rounded-full" onClick={() => void buy()} disabled={buying || !chosen} data-testid="button-gift-buy">
            {buying ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Gift className="mr-2 h-4 w-4" />}
            {chosen ? `Buy gift · ${money(chosen.priceCents)}` : "Buy gift"}
          </Button>
          <p className="text-center text-[11px] text-muted-foreground">One-time payment through Stripe. Promo codes work at checkout.</p>
        </section>

        <aside className="space-y-3 rounded-2xl border border-border/60 p-5" data-testid="gift-redeem">
          <h2 className="text-lg font-bold">Got a gift code?</h2>
          {redeemed ? (
            <div className="space-y-2 text-sm" data-testid="gift-redeemed">
              <p className="font-semibold text-green-500">Gift redeemed! 🎉</p>
              <p>{redeemed.label} is on your account{redeemed.extended ? " (added to your current gift)" : ""}: {redeemed.credits.toLocaleString()} credits, until {new Date(redeemed.until).toLocaleDateString()}.</p>
              <Button asChild className="w-full rounded-full"><Link href="/generate">Start creating</Link></Button>
            </div>
          ) : isAuthenticated ? (
            <>
              <Input value={code} placeholder="GIFT-XXXX-XXXX-XXXX" onChange={(e) => setCode(e.target.value)} className="font-mono uppercase" data-testid="input-gift-code" />
              <Button className="w-full rounded-full" onClick={() => void redeem()} disabled={redeeming || code.trim().length < 12} data-testid="button-gift-redeem">
                {redeeming ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null} Redeem
              </Button>
              <p className="text-[11px] text-muted-foreground">Your plan starts now and ends on its own. Nothing to pay.</p>
            </>
          ) : (
            <>
              <p className="text-sm text-muted-foreground">Create a free account or sign in, then enter your code.</p>
              <Button asChild className="w-full rounded-full">
                <Link href={buildAuthUrl("/register", { returnTo: `/gift${code ? `?code=${encodeURIComponent(code)}` : ""}` })}>Create account to redeem</Link>
              </Button>
              <Button asChild variant="outline" className="w-full rounded-full">
                <Link href={buildAuthUrl("/login", { returnTo: `/gift${code ? `?code=${encodeURIComponent(code)}` : ""}` })}>Sign in</Link>
              </Button>
            </>
          )}
        </aside>
      </div>

      <section className="mt-10 grid gap-6 md:grid-cols-[320px_1fr]" data-testid="gift-details">
        <div className="rounded-2xl border border-primary/30 bg-primary/5 p-5">
          <h2 className="text-lg font-bold">What they get</h2>
          <ul className="mt-3 space-y-2 text-sm">
            {GIFT_INCLUDES.map((item) => (
              <li key={item} className="flex items-start gap-2"><Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" /><span>{item}</span></li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-muted-foreground">Pro gives more credits each month than Starter. Otherwise they are the same.</p>
        </div>
        <div className="rounded-2xl border border-border/60 p-5">
          <h2 className="text-lg font-bold">What they can use credits for</h2>
          <p className="mt-1 text-sm text-muted-foreground">Credits work anywhere on AIBeatSync. Every tool shows the cost before anything is made.</p>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            {CREDIT_USES.map(({ icon: Icon, title, text }) => (
              <div key={title} className="flex gap-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10"><Icon className="h-4 w-4 text-primary" /></div>
                <div><div className="text-sm font-semibold">{title}</div><p className="text-xs text-muted-foreground">{text}</p></div>
              </div>
            ))}
          </div>
          <p className="mt-4 text-xs text-muted-foreground">See every price on the <Link href="/pricing" className="font-semibold text-primary underline">pricing page</Link>.</p>
        </div>
      </section>
    </div>
  );
}
