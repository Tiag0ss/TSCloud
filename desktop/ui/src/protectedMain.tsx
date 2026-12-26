import { ThemeProvider } from "@tiag0ss/tsui";
import { createRoot } from "react-dom/client";
import { ProtectedPanel } from "./ProtectedPanel";

const root = document.getElementById("root");
if (!root) throw new Error("root");

createRoot(root).render(
  <ThemeProvider>
    <ProtectedPanel />
  </ThemeProvider>,
);
