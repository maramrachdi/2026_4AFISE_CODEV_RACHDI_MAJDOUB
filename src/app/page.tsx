import { GameShell } from "@/ui/GameShell";
import { parseSeedParam } from "@/ui/seed";

interface HomePageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function HomePage({ searchParams }: HomePageProps) {
  const params = await searchParams;
  return <GameShell seed={parseSeedParam(params.seed)} />;
}
