"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { authClient } from "@/lib/auth/client";
import { authErrorMessage, unwrap } from "./auth-errors";

export function GoogleButton({ next }: { next: string }) {
  const [pending, setPending] = useState(false);

  async function onClick() {
    setPending(true);
    try {
      unwrap(await authClient.signIn.social({ provider: "google", callbackURL: `${window.location.origin}${next}` }));
    } catch (err) {
      toast.error(authErrorMessage(err));
      setPending(false);
    }
  }

  return (
    <Button type="button" variant="outline" className="w-full rounded-full" disabled={pending} onClick={onClick}>
      <svg viewBox="0 0 24 24" aria-hidden="true" className="size-4">
        <path fill="#EA4335" d="M12 10.2v3.9h5.4c-.2 1.4-1.6 4-5.4 4-3.3 0-5.9-2.7-5.9-6s2.6-6 5.9-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.8 3.5 14.6 2.5 12 2.5 6.8 2.5 2.6 6.7 2.6 12s4.2 9.5 9.4 9.5c5.4 0 9-3.8 9-9.2 0-.6-.1-1.1-.2-1.6H12z" />
      </svg>
      Google-ээр үргэлжлүүлэх
    </Button>
  );
}
