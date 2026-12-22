import type { Metadata } from "next";
import { Explore } from "@/components/Explore";

export const metadata: Metadata = { title: "Explore | Bhatkanti" };

export default function Page() {
  return <Explore />;
}
