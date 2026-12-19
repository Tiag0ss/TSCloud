"use client";

import { useEffect } from "react";

declare global {
  interface Window {
    SwaggerUIBundle?: (options: Record<string, unknown>) => void;
  }
}

export function SwaggerDocs() {
  useEffect(() => {
    const css = document.createElement("link");
    css.rel = "stylesheet";
    css.href = "/swagger/swagger-ui.css";
    document.head.appendChild(css);
    const script = document.createElement("script");
    script.src = "/swagger/swagger-ui-bundle.js";
    script.onload = () => {
      window.SwaggerUIBundle?.({
        url: "/api/openapi",
        dom_id: "#swagger",
        oauth2RedirectUrl: `${window.location.origin}/swagger/oauth2-redirect.html`,
        presets: undefined,
      });
    };
    document.body.appendChild(script);
    return () => {
      css.remove();
      script.remove();
    };
  }, []);

  return <div id="swagger" className="min-h-screen bg-white" />;
}
