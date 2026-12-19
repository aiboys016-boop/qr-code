"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useMe } from "@/hooks/useAuth";

export function HomeAuthRedirect() {
  const router = useRouter();
  const { data: me, isSuccess } = useMe();

  useEffect(() => {
    // On the public demo everyone is auto-signed-in, so keep the home page visible there.
    if (isSuccess && me && !(me as { demo?: boolean }).demo) {
      router.replace("/dashboard");
    }
  }, [isSuccess, me, router]);

  return null;
}
