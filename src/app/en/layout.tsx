import type { Metadata, Viewport } from "next";
import "../globals.css";
import { buildRootMetadata, rootViewport, RootDocument } from "@/components/layout/root-document";

export const viewport: Viewport = rootViewport;

export function generateMetadata(): Promise<Metadata> {
  return buildRootMetadata("en");
}

export default function EnglishRootLayout({ children }: { children: React.ReactNode }) {
  return <RootDocument locale="en">{children}</RootDocument>;
}
