import { useRoute, Link } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Loader2, Gift, Download, Clapperboard } from "lucide-react";

interface SharedVideo {
  title: string | null;
  createdAt: string;
  url: string;
  poster: string | null;
}

export default function SharedVideo() {
  const [, params] = useRoute("/v/:token");
  const token = params?.token;

  const { data, isLoading, error } = useQuery({
    queryKey: ["shared-video", token],
    queryFn: async (): Promise<SharedVideo> => {
      const res = await fetch(`/api/shared/video/${token}`);
      if (!res.ok) throw new Error("Not found");
      return res.json();
    },
    enabled: !!token,
  });

  const heading = (data?.title ?? "").replace(/^Holiday card:\s*/i, "") || "A video card for you";

  return (
    <div className="container mx-auto px-4 py-16 max-w-lg">
      {isLoading ? (
        <div className="flex items-center justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
      ) : error || !data ? (
        <div className="text-center py-16">
          <Clapperboard className="h-10 w-10 mx-auto text-muted-foreground mb-4" />
          <p className="text-muted-foreground">This video isn't available.</p>
        </div>
      ) : (
        <Card className="bg-card/50 border-card-border overflow-hidden">
          <div className="h-1 w-full bg-gradient-electric" />
          <CardContent className="p-6 space-y-4">
            <div className="flex items-center gap-2">
              <div className="h-9 w-9 rounded-lg bg-primary/10 flex items-center justify-center">
                <Gift className="h-5 w-5 text-primary" />
              </div>
              <div className="min-w-0">
                <h1 className="font-semibold truncate">{heading}</h1>
                <p className="text-xs text-muted-foreground">Shared from AIBeatSync</p>
              </div>
            </div>
            <video controls playsInline preload="metadata" src={data.url} poster={data.poster ?? undefined} className="w-full rounded-lg bg-black" />
            <div className="flex items-center gap-2 pt-1">
              <a href={data.url} download>
                <Button variant="outline" size="sm"><Download className="h-4 w-4 mr-2" /> Download</Button>
              </a>
              <Link href="/holiday-card" className="ml-auto">
                <Button size="sm" className="bg-gradient-electric text-white border-0"><Gift className="h-4 w-4 mr-2" /> Make your own card</Button>
              </Link>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
