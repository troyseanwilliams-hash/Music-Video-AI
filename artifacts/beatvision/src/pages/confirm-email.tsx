import { useEffect, useMemo } from "react";
import { Link, useLocation } from "wouter";
import { Loader2, MailCheck } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { useSEO } from "@/hooks/useSEO";
import { ConfirmEmailPanel } from "@/components/ConfirmEmailPanel";
import { Button } from "@/components/ui/button";
import { buildAuthUrl } from "@/lib/authIntent";

/** Where the emailed link lands (?code=12345678), and where the banner sends people to type the code. */
export default function ConfirmEmail() {
  useSEO({ title: "Confirm your email", description: "Confirm your AIBeatSync email address.", canonical: "/confirm-email", noindex: true });
  const { user, isLoading } = useAuth();
  const [, setLocation] = useLocation();
  const params = useMemo(() => new URLSearchParams(typeof window === "undefined" ? "" : window.location.search), []);
  const code = (params.get("code") ?? "").replace(/\D/g, "").slice(0, 8);
  const rawReturn = params.get("returnTo") ?? "";
  const returnTo = rawReturn.startsWith("/") && !rawReturn.startsWith("//") && !rawReturn.startsWith("/confirm-email") ? rawReturn : "/dashboard";

  // The link only works for the account it was sent to, so sign in first.
  useEffect(() => {
    if (isLoading || user) return;
    const back = `/confirm-email${code ? `?code=${code}` : ""}`;
    setLocation(buildAuthUrl("/login", { returnTo: back }));
  }, [isLoading, user, code, setLocation]);

  if (isLoading || !user) {
    return <div className="flex flex-1 items-center justify-center py-24"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>;
  }

  return (
    <div className="container mx-auto max-w-lg px-4 py-16" data-testid="page-confirm-email">
      <MailCheck className="mb-4 h-10 w-10 text-primary" />
      <h1 className="mb-4 text-3xl font-extrabold tracking-tight">{user.emailConfirmed === false ? "Confirm your email" : "Your email is confirmed"}</h1>
      {user.emailConfirmed === false ? (
        <ConfirmEmailPanel initialCode={code} autoSubmit={!!code} reason="One quick step: confirm your email to download, share and use every tool." />
      ) : (
        <ConfirmEmailPanel />
      )}
      {user.emailConfirmed !== false && (
        <Button asChild className="mt-6 rounded-full" data-testid="button-confirm-continue">
          <Link href={returnTo}>Continue</Link>
        </Button>
      )}
    </div>
  );
}
