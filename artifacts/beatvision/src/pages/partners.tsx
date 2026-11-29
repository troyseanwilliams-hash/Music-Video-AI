import { useState } from "react";
import { Link } from "wouter";
import { CheckCircle2, Coins, Loader2, Megaphone, Sparkles, Youtube } from "lucide-react";
import { useSEO } from "@/hooks/useSEO";
import { useToast } from "@/hooks/use-toast";
import { trackEvent } from "@/lib/analytics";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

// Keep in step with api-server lib/partnerApplication.ts.
const SUBSCRIBER_RANGES = ["1,000–10,000", "10,000–100,000", "100,000–1 million", "Over 1 million"] as const;

const CHANNELS = [
  {
    name: "Strange or True",
    handle: "@StrangeOrTrue",
    url: "https://www.youtube.com/@StrangeOrTrue",
    blurb: "Viral UAP sightings, strange weather and conspiracy claims, one topic at a time. We gather the clips, check the sources and give every story a verdict. Sometimes it's both.",
  },
  {
    name: "No Boss No Filter",
    handle: "@NoBossNoFilter",
    url: "https://www.youtube.com/@NoBossNoFilter",
    blurb: "The voice of people who got fired. Real stories of layoffs, the job market today and building a no-boss life. New episodes every week.",
  },
];

const PERKS = [
  { icon: Coins, title: "Free monthly credits", text: "Make AI videos, narration, images and music for your channel with credits from us every month." },
  { icon: Megaphone, title: "Featured on AIBeatSync", text: "Partner channels are showcased on this page and in our community." },
  { icon: Sparkles, title: "Early access", text: "Try new tools first and tell us what your channel needs next." },
];

export default function Partners() {
  useSEO({
    title: "YouTube Partners | AIBeatSync",
    description: "Watch our YouTube channels, and apply to the AIBeatSync YouTube Partner program: free monthly credits to make videos for your channel.",
    canonical: "/partners",
  });
  const { toast } = useToast();
  const [form, setForm] = useState({ name: "", email: "", channelUrl: "", subscribers: "", niche: "", message: "", website: "" });
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  async function apply(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await fetch("/api/partners/apply", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(data.error || "Please try again.");
      setSent(true);
      trackEvent("partner_application_sent", { subscribers: form.subscribers });
    } catch (err) {
      toast({ title: "Application not sent", description: err instanceof Error ? err.message : "Please try again.", variant: "destructive" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="container mx-auto max-w-4xl px-4 py-10 sm:py-14">
      <header className="mb-10 text-center">
        <div className="mb-3 inline-flex h-12 w-12 items-center justify-center rounded-xl bg-red-600 shadow-glow">
          <Youtube className="h-6 w-6 text-white" />
        </div>
        <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">YouTube Partners</h1>
        <p className="mx-auto mt-3 max-w-2xl text-muted-foreground">
          The channels we make with AIBeatSync, and a program for creators who want to make more with it.
        </p>
      </header>

      <section className="mb-14" aria-labelledby="our-channels">
        <h2 id="our-channels" className="mb-4 text-xl font-semibold">Our channels</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          {CHANNELS.map((c) => (
            <div key={c.handle} className="flex flex-col rounded-xl border border-card-border bg-card p-5" data-testid={`partner-channel-${c.handle.slice(1)}`}>
              <div className="mb-2 flex items-center gap-2">
                <Youtube className="h-5 w-5 text-red-500" />
                <h3 className="font-semibold">{c.name}</h3>
              </div>
              <p className="mb-1 text-sm text-muted-foreground">{c.handle}</p>
              <p className="mb-4 flex-1 text-sm leading-relaxed">{c.blurb}</p>
              <a href={`${c.url}?sub_confirmation=1`} target="_blank" rel="noopener noreferrer"
                onClick={() => trackEvent("partner_channel_clicked", { channel: c.handle })}>
                <Button className="w-full bg-red-600 text-white hover:bg-red-700">Subscribe on YouTube</Button>
              </a>
            </div>
          ))}
        </div>
      </section>

      <section className="mb-10" aria-labelledby="partner-program">
        <h2 id="partner-program" className="mb-2 text-xl font-semibold">Partner with us</h2>
        <p className="mb-6 text-muted-foreground">
          Run a YouTube channel with at least 1,000 subscribers? Make videos with AIBeatSync, tell your viewers where you
          made them, and we&apos;ll support your channel.
        </p>
        <div className="mb-6 grid gap-4 sm:grid-cols-3">
          {PERKS.map(({ icon: Icon, title, text }) => (
            <div key={title} className="rounded-xl border border-border/60 bg-secondary/20 p-4">
              <Icon className="mb-2 h-5 w-5 text-primary" />
              <h3 className="mb-1 text-sm font-semibold">{title}</h3>
              <p className="text-xs leading-relaxed text-muted-foreground">{text}</p>
            </div>
          ))}
        </div>
        <ol className="mb-2 list-decimal space-y-1 pl-5 text-sm">
          <li>Apply below with your channel link.</li>
          <li>We review every channel: subscribers, recent views and content fit. We reply by email, usually within a week.</li>
          <li>Once approved, make videos with your monthly credits and add &ldquo;Made with AIBeatSync&rdquo; and a link to aibeatsync.com in the description.</li>
        </ol>
        <p className="text-xs text-muted-foreground">Channels need at least 1,000 subscribers and content that follows YouTube&apos;s guidelines. Not every application is accepted.</p>
      </section>

      <section className="rounded-xl border border-border/60 bg-card p-5 sm:p-6" aria-labelledby="apply">
        <h2 id="apply" className="mb-4 text-xl font-semibold">Apply</h2>
        {sent ? (
          <div className="flex items-start gap-3" data-testid="partner-apply-sent">
            <CheckCircle2 className="mt-0.5 h-5 w-5 text-primary" />
            <p className="text-sm">Thanks! We&apos;ve got your application and will reply to {form.email} after we review your channel.
              Meanwhile, <Link href="/editor" className="font-semibold text-primary underline">try Creator Studio</Link>.</p>
          </div>
        ) : (
          <form onSubmit={apply} className="grid gap-3 sm:grid-cols-2" data-testid="partner-apply-form">
            <label className="text-xs">Your name
              <Input required minLength={2} maxLength={80} value={form.name} onChange={set("name")} />
            </label>
            <label className="text-xs">Email
              <Input required type="email" maxLength={200} value={form.email} onChange={set("email")} />
            </label>
            <label className="text-xs sm:col-span-2">YouTube channel link
              <Input required type="url" maxLength={200} placeholder="https://www.youtube.com/@yourchannel" value={form.channelUrl} onChange={set("channelUrl")} />
            </label>
            <label className="text-xs">Subscribers
              <select required value={form.subscribers} onChange={set("subscribers")}
                className="mt-0 h-9 w-full rounded-md border border-border/60 bg-background px-2 text-sm" data-testid="select-partner-subscribers">
                <option value="" disabled>Choose…</option>
                {SUBSCRIBER_RANGES.map((r) => <option key={r} value={r}>{r}</option>)}
              </select>
            </label>
            <label className="text-xs">What your channel is about
              <Input maxLength={120} placeholder="e.g. true crime, music, tech reviews" value={form.niche} onChange={set("niche")} />
            </label>
            <label className="text-xs sm:col-span-2">What would you make with AIBeatSync? (optional)
              <Textarea rows={3} maxLength={2000} value={form.message} onChange={set("message")} />
            </label>
            {/* Hidden from people; bots fill it in. */}
            <input type="text" name="website" tabIndex={-1} autoComplete="off" value={form.website} onChange={set("website")}
              className="hidden" aria-hidden="true" />
            <div className="sm:col-span-2">
              <Button type="submit" disabled={busy} className="bg-gradient-electric text-white" data-testid="button-partner-apply">
                {busy ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Sending…</> : "Send application"}
              </Button>
            </div>
          </form>
        )}
      </section>
    </div>
  );
}
