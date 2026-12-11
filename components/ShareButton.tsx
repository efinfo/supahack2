"use client";

import { useState } from "react";

export default function ShareButton({ title }: { title: string }) {
  const [copied, setCopied] = useState(false);

  const share = async () => {
    const url = window.location.href;
    if (navigator.share) {
      try {
        await navigator.share({ title, url });
        return;
      } catch {
        // el usuario canceló; cae a copiar la liga
      }
    }
    await navigator.clipboard.writeText(url);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <button onClick={share} className="rounded-full bg-emerald-400 px-6 py-4 text-lg font-extrabold text-black">
      {copied ? "¡Liga copiada!" : "Compartir liga"}
    </button>
  );
}
