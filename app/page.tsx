import { redirect } from "next/navigation"

// next.config.ts redirects / first; this is the fallback.
export default function Home() {
  redirect("/workspace")
}
