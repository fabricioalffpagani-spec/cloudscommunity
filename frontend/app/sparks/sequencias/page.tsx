"use client";

import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { Sequences } from "./Sequences";

function Route() {
  const params = useSearchParams();
  const id = params.get("id");
  const sparkId = params.get("spark");
  const commentId = params.get("comment");
  return <Sequences key={id ? `${id}:${sparkId ?? ""}:${commentId ?? ""}` : "directory"} id={id} onlyMine={params.get("mine") === "1"} initialSpark={sparkId} initialComment={commentId} />;
}

export default function SequencesPage() {
  return <Suspense fallback={<p>Carregando sequências…</p>}><Route /></Suspense>;
}
