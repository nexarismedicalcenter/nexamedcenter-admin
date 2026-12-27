import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Administration | NEXA Medical Center",
  description: "Console privée de gestion NEXA Medical Center.",
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="fr-HT">
      <body>{children}</body>
    </html>
  );
}
