import { StoreProvider, useStore } from "./state/store";
import { Shell } from "./components/Shell";
import { Studio } from "./views/Studio";
import { Converter } from "./views/Converter";
import { AutoSync } from "./views/AutoSync";
import { AiAlign } from "./views/AiAlign";
import { WhisperImport } from "./views/WhisperImport";
import { Lyrics } from "./views/Lyrics";
import { Preview } from "./views/Preview";
import { Editor } from "./views/Editor";
import { Validator } from "./views/Validator";

function Router() {
  const { route } = useStore();
  switch (route) {
    case "konverter": return <Converter />;
    case "autosync": return <AutoSync />;
    case "ai": return <AiAlign />;
    case "whisper": return <WhisperImport />;
    case "lyrics": return <Lyrics />;
    case "preview": return <Preview />;
    case "editor": return <Editor />;
    case "validator": return <Validator />;
    default: return <Studio />;
  }
}

export default function App() {
  return (
    <StoreProvider>
      <Shell>
        <Router />
      </Shell>
    </StoreProvider>
  );
}
