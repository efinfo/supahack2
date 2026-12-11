"use client";

import { useState } from "react";

// Copia un texto aunque el navegador no dé permiso de portapapeles.
async function copiar(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try {
      ok = document.execCommand("copy");
    } catch {
      ok = false;
    }
    ta.remove();
    return ok;
  }
}

export default function ShareButton({ title }: { title: string }) {
  const [copied, setCopied] = useState(false);
  const [link, setLink] = useState("");

  const share = async () => {
    const url = window.location.href;
    setLink(url); // la liga queda siempre a la vista, pase lo que pase
    const ok = await copiar(url);
    setCopied(ok);
    setTimeout(() => setCopied(false), 2500);
    // En teléfono y tableta además se abre la hoja de compartir.
    const tactil = window.matchMedia("(pointer: coarse)").matches;
    if (tactil && navigator.share) {
      try {
        await navigator.share({ title, url });
      } catch {
        // cancelado: la liga ya quedó copiada
      }
    }
  };

  return (
    <div className="flex flex-col gap-2">
      <button onClick={share} className="rounded-full border border-white/20 px-3 py-2 text-sm font-semibold text-white/80">
        {copied ? "¡Liga copiada!" : "🔗 Compartir liga"}
      </button>
      {link ? (
        <input
          readOnly
          value={link}
          onFocus={(e) => e.target.select()}
          aria-label="Liga del fotovideo"
          className="rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-center text-sm text-white/80"
        />
      ) : null}
    </div>
  );
}
