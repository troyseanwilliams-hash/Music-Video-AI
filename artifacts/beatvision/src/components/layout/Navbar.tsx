import { Link, useLocation } from "wouter";
import { Button } from "@/components/ui/button";
import { ThemeToggle } from "@/components/ThemeToggle";
import { useAuth } from "@/hooks/useAuth";
import { buildAuthUrl } from "@/lib/authIntent";
import { cardSeasonLive } from "@/lib/cardSeason";
import { useGetDashboardStats, getGetDashboardStatsQueryKey } from "@workspace/api-client-react";
import {
  Video, ImageIcon, LayoutDashboard, Wand2, LogOut, Loader2, ShieldCheck,
    MessageSquare, Menu, X, Film, CreditCard, Compass, Music2, Settings, Sparkles, Gift,
    ChevronDown, Mic2, LifeBuoy, Youtube,
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { useEffect, useState } from "react";

export function Navbar() {
  const [location] = useLocation();
  const { user, isAuthenticated, logout, isLoading: isAuthLoading } = useAuth();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [location]);

  const { data: stats } = useGetDashboardStats({
    query: {
      queryKey: getGetDashboardStatsQueryKey(),
      enabled: isAuthenticated,
      refetchInterval: 15000, // keep the "processing" pill fresh across pages
    }
  });

  const processingCount = ((stats as unknown as { activeJobs?: unknown[] })?.activeJobs?.length) ?? 0;

  // "Any audio -> short videos": one Create menu with a path per kind of audio,
  // then My Gallery, Pricing and Help. Secondary tools live under Create.
  const createLinks = [
    { href: "/editor", label: "Creator Studio", desc: "Your footage, presenter layouts, captions", icon: Video },
    { href: "/generate", label: "Song or Story Video", desc: "AI visuals from a song or a script", icon: Wand2 },
    { href: "/podcast", label: "Podcast Clips", desc: "Captioned clips from an episode", icon: Mic2 },
    { href: "/holiday-card", label: "Video Cards", desc: "Holiday, birthday and Valentine's cards from your photos", icon: Gift },
    { href: "/soundtracks", label: "Music", desc: "Generate songs and instrumentals", icon: Music2 },
    { href: "/images", label: "Images", desc: "AI images for scenes and thumbnails", icon: ImageIcon },
  ];
  // Video cards get their own top-menu link through Valentine's Day.
  const cardSeason = cardSeasonLive();
  const topBarLinks = [
    ...(cardSeason ? [{ href: "/holiday-card", label: "Video Cards", icon: Gift }] : []),
    ...(isAuthenticated ? [{ href: "/gallery", label: "My Gallery", icon: Film }] : []),
    { href: "/pricing", label: "Pricing", icon: CreditCard },
    { href: "/support", label: "Help", icon: LifeBuoy },
  ];
  // Account dropdown: account-level pages not in the top bar.
  const accountLinks = [
    { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
    { href: "/gallery", label: "My Gallery", icon: Film },
    { href: "/prompt-studio", label: "Prompt Studio", icon: Sparkles },
    { href: "/explore", label: "Explore", icon: Compass },
  ];
  const createActive = createLinks.some((l) => location === l.href);

  return (
    <>
      <header className="sticky top-0 z-50 w-full border-b border-border/50 bg-background/80 backdrop-blur supports-[backdrop-filter]:bg-background/60">
        <div className="mx-auto flex h-16 w-full items-center justify-between px-4">
          <div className="flex items-center gap-8">
            <Link href="/" className="flex items-center gap-2 transition-opacity hover:opacity-80">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-electric shadow-glow">
                <Video className="h-5 w-5 text-white" />
              </div>
              <span className="font-bold text-lg sm:text-xl tracking-tight">
                AIBeatSync
              </span>
            </Link>

            <nav className="hidden lg:flex items-center gap-5" aria-label="Main">
              <DropdownMenu modal={false}>
                <DropdownMenuTrigger asChild>
                  <button
                    className={`flex items-center gap-1 whitespace-nowrap text-sm font-medium transition-colors hover:text-primary ${createActive ? "text-foreground" : "text-muted-foreground"}`}
                    data-testid="nav-create"
                  >
                    Create <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent className="w-72" align="start">
                  {createLinks.map((l) => (
                    <DropdownMenuItem key={l.href} asChild>
                      <Link href={l.href} className="cursor-pointer flex items-start gap-3 py-2" data-testid={`nav-create-${l.href.slice(1)}`}>
                        <l.icon className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                        <span className="flex flex-col">
                          <span className="font-medium">{l.label}</span>
                          <span className="text-xs text-muted-foreground">{l.desc}</span>
                        </span>
                      </Link>
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
              {topBarLinks.map((l) => (
                <Link
                  key={l.href}
                  href={l.href}
                  className={`whitespace-nowrap text-sm font-medium transition-colors hover:text-primary ${location === l.href ? 'text-foreground' : 'text-muted-foreground'}`}
                >
                  {l.label}
                </Link>
              ))}
            </nav>
          </div>

          <div className="flex items-center gap-3">
            {isAuthenticated && processingCount > 0 && (
              <Link
                href="/dashboard"
                className="flex items-center gap-1.5 rounded-full border border-primary/40 bg-primary/10 px-3 py-1 text-sm font-medium text-primary transition-opacity hover:opacity-80"
                aria-label={`${processingCount} video${processingCount === 1 ? "" : "s"} processing`}
              >
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span className="hidden sm:inline">{processingCount} processing</span>
                <span className="sm:hidden">{processingCount}</span>
              </Link>
            )}
            {/* On phones the Cards link takes this spot during card season. */}
            <span className={cardSeason ? "hidden sm:inline-flex" : "contents"}><ThemeToggle /></span>
            {isAuthenticated && stats && (
              <div
                className="hidden sm:flex items-center gap-2 rounded-full border border-border/50 bg-secondary/50 px-3 py-1 text-sm font-medium"
                aria-label={`Plan: ${stats.subscriptionCredits} · Top-up: ${stats.topupCredits}`}
                data-testid="navbar-credits"
              >
                <Wand2 className="h-4 w-4 text-primary" />
                <span>{stats.creditsRemaining}</span>
              </div>
            )}

            {isAuthLoading ? (
              <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
            ) : isAuthenticated && user ? (
              <>
                <DropdownMenu modal={false}>
                  <DropdownMenuTrigger asChild>
                    <Button variant="ghost" className="relative h-9 w-9 rounded-full" aria-label="Account menu">
                      <Avatar className="h-9 w-9 border border-border/50">
                        <AvatarImage src={user.profileImageUrl || undefined} alt={user.firstName || 'User'} />
                        <AvatarFallback className="bg-primary/20 text-primary">
                          {user.firstName?.charAt(0) || user.email?.charAt(0) || 'U'}
                        </AvatarFallback>
                      </Avatar>
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent className="w-56" align="end" forceMount>
                    <div className="flex items-center justify-start gap-2 p-2">
                      <div className="flex flex-col space-y-1 leading-none">
                        {user.firstName && <p className="font-medium">{user.firstName} {user.lastName}</p>}
                        <p className="w-[200px] truncate text-sm text-muted-foreground">
                          {user.email}
                        </p>
                      </div>
                    </div>
                    <DropdownMenuSeparator />
                    {accountLinks.map((l) => (
                      <DropdownMenuItem key={l.href} asChild>
                        <Link href={l.href} className="cursor-pointer flex items-center">
                          <l.icon className="mr-2 h-4 w-4" />
                          <span>{l.label}</span>
                        </Link>
                      </DropdownMenuItem>
                    ))}
                    <DropdownMenuSeparator />
                    <DropdownMenuItem asChild>
                      <Link href="/redeem" className="cursor-pointer flex items-center">
                        <Gift className="mr-2 h-4 w-4" />
                        <span>Redeem code</span>
                      </Link>
                    </DropdownMenuItem>
                    <DropdownMenuItem asChild>
                      <Link href="/settings" className="cursor-pointer flex items-center">
                        <Settings className="mr-2 h-4 w-4" />
                        <span>Settings</span>
                      </Link>
                    </DropdownMenuItem>
                    <DropdownMenuItem asChild>
                      <Link href="/support" className="cursor-pointer flex items-center">
                        <MessageSquare className="mr-2 h-4 w-4" />
                        <span>Support</span>
                      </Link>
                    </DropdownMenuItem>
                    {user.isAdmin === true && (
                      <>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem asChild>
                          <Link href="/admin" className="cursor-pointer flex items-center">
                            <ShieldCheck className="mr-2 h-4 w-4 text-primary" />
                            <span>Admin</span>
                          </Link>
                        </DropdownMenuItem>
                      </>
                    )}
                    <DropdownMenuSeparator />
                    <DropdownMenuItem asChild>
                      <Link href="/gift" className="cursor-pointer flex items-center" data-testid="nav-gift">
                        <Gift className="mr-2 h-4 w-4 text-primary" />
                        <span>Gift a plan</span>
                      </Link>
                    </DropdownMenuItem>
                    <DropdownMenuItem asChild>
                      <Link href="/partners" className="cursor-pointer flex items-center" data-testid="nav-partners">
                        <Youtube className="mr-2 h-4 w-4 text-red-500" />
                        <span>YouTube Partners</span>
                      </Link>
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem onClick={() => logout()} className="text-destructive focus:text-destructive cursor-pointer">
                      <LogOut className="mr-2 h-4 w-4" />
                      <span>Log out</span>
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>

                {/* Mobile hamburger — hidden on lg+ */}
                <button
                  className="lg:hidden flex items-center justify-center h-10 w-10 rounded-lg border border-border/50 bg-secondary/40 hover:bg-secondary/70 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                  onClick={() => setMobileMenuOpen((v) => !v)}
                  aria-label={mobileMenuOpen ? "Close menu" : "Open menu"}
                  aria-expanded={mobileMenuOpen}
                  aria-controls="mobile-nav-panel"
                >
                  {mobileMenuOpen
                    ? <X className="h-5 w-5" aria-hidden="true" />
                    : <Menu className="h-5 w-5" aria-hidden="true" />}
                </button>
              </>
            ) : (
              <div className="flex items-center gap-3">
                {cardSeason && location !== "/holiday-card" && (
                  <Link href="/holiday-card" className="lg:hidden flex items-center gap-1 whitespace-nowrap text-sm font-medium text-amber-600 hover:text-amber-500 dark:text-[#e8c46a] dark:hover:text-[#f0d080]" data-testid="nav-mobile-cards">
                    <Gift className="h-4 w-4" aria-hidden="true" />
                    Cards
                  </Link>
                )}
                <Link href={buildAuthUrl("/login", { returnTo: "/editor" })} className="text-sm font-medium text-muted-foreground hover:text-foreground hidden sm:block">
                  Sign in
                </Link>
                <Link href={buildAuthUrl("/register", { returnTo: "/editor" })}>
                  <Button className="bg-gradient-electric text-white shadow-glow hover:opacity-90 transition-opacity border-0">
                    <span className="sm:hidden">Start</span>
                    <span className="hidden sm:inline">Get Started</span>
                  </Button>
                </Link>
                {/* Mobile hamburger for logged-out visitors — reach Create/Pricing/Help */}
                <button
                  className="lg:hidden flex items-center justify-center h-10 w-10 rounded-lg border border-border/50 bg-secondary/40 hover:bg-secondary/70 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                  onClick={() => setMobileMenuOpen((v) => !v)}
                  aria-label={mobileMenuOpen ? "Close menu" : "Open menu"}
                  aria-expanded={mobileMenuOpen}
                  aria-controls="mobile-nav-panel"
                >
                  {mobileMenuOpen
                    ? <X className="h-5 w-5" aria-hidden="true" />
                    : <Menu className="h-5 w-5" aria-hidden="true" />}
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Mobile slide-down nav panel */}
      {mobileMenuOpen && (
        <div id="mobile-nav-panel" className="lg:hidden fixed top-16 inset-x-0 z-40 max-h-[calc(100dvh-4rem)] overflow-y-auto overscroll-contain border-b border-border/50 bg-background/95 backdrop-blur shadow-lg">
          <nav aria-label="Mobile" className="container mx-auto px-4 py-3 flex flex-col gap-1">
            {[
              { title: "Create", links: createLinks },
              { title: "Your account", links: [...topBarLinks, ...(isAuthenticated ? accountLinks.filter((l) => l.href !== "/gallery") : []), { href: "/gift", label: "Gift a plan", icon: Gift }, { href: "/partners", label: "YouTube Partners", icon: Youtube }] },
            ].map((group) => (
              <div key={group.title} className="flex flex-col gap-1">
                <p className="px-3 pt-2 pb-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                  {group.title === "Your account" && !isAuthenticated ? "More" : group.title}
                </p>
                {group.links.map(({ href, label, icon: Icon }) => (
                  <Link
                    key={href}
                    href={href}
                    onClick={() => setMobileMenuOpen(false)}
                    className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
                      location === href
                        ? "bg-primary/10 text-primary"
                        : "text-muted-foreground hover:bg-secondary/60 hover:text-foreground"
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    {label}
                  </Link>
                ))}
              </div>
            ))}

            {/* Credits summary on mobile */}
            {isAuthenticated && stats && (
              <div className="mt-2 pt-2 border-t border-border/40 flex items-center gap-2 px-3 py-2 text-sm text-muted-foreground">
                <Wand2 className="h-4 w-4 text-primary" />
                <span><strong className="text-foreground">{stats.creditsRemaining}</strong> credits remaining</span>
              </div>
            )}

            {/* Sign-in prompt for logged-out visitors */}
            {!isAuthenticated && (
              <div className="mt-2 pt-2 border-t border-border/40 flex flex-col gap-1">
                <Link
                  href={buildAuthUrl("/login", { returnTo: "/editor" })}
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-muted-foreground hover:bg-secondary/60 hover:text-foreground"
                >
                  <LogOut className="h-4 w-4 shrink-0 rotate-180" aria-hidden="true" />
                  Sign in
                </Link>
                <Link
                  href={buildAuthUrl("/register", { returnTo: "/editor" })}
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-white bg-primary hover:bg-primary/90"
                >
                  <Wand2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                  Get Started
                </Link>
              </div>
            )}
          </nav>
        </div>
      )}
    </>
  );
}
