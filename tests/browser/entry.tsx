import React from "react";
import { createRoot } from "react-dom/client";
import { ChainEditor } from "../../components/chain-editor";
import { ChainList } from "../../components/chain-list";
import { Shell } from "../../components/shell";
import { ThemeProvider } from "../../components/theme";
import { chain, model } from "./fixture";
const view = new URLSearchParams(window.location.search).get("view");
const builtIn = { ...chain, managed_by: null };
const chains = [
  chain,
  {
    ...chain,
    id: "44444444-4444-4444-8444-444444444444",
    name: "Office politics, but funny",
    description: "Your daily meeting could use a punchline.",
  },
  {
    ...chain,
    id: "55555555-5555-4555-8555-555555555555",
    managed_by: null,
    name: "Factory meme captions",
    description: "The original Checked Factory workflow.",
  },
];
createRoot(document.getElementById("root")!).render(
  <ThemeProvider>
    <Shell email="superadmin@example.test">
      {view === "list" ? (
        <ChainList chains={chains} latestRuns={[]} />
      ) : (
        <ChainEditor
          initial={view === "new" ? null : view === "builtin" ? builtIn : chain}
          models={[model]}
        />
      )}
    </Shell>
  </ThemeProvider>,
);
void React;
