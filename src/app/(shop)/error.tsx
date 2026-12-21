"use client";

import { ErrorView } from "@/components/error-view";

// Storefront and account pages: the header and footer stay, only the page body is replaced.
export default function ShopError({ error, retry }: { error: unknown; retry: () => void }) {
  return <ErrorView error={error} retry={retry} />;
}
