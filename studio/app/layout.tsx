import "./globals.css";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Creative Agent Studio",
  description: "Interactive creative agent powered by fal",
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
