import { ThreadView } from "@/components/ThreadView";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

type PageProps = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ view?: string }>;
};

export default async function ThreadPage({ params, searchParams }: PageProps) {
  const { id } = await params;
  const { view } = await searchParams;
  return <ThreadView threadId={id} mode={view === "all" ? "all" : "top"} />;
}
