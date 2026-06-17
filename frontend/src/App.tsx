import AppRoutes from "./routes/AppRoutes";
import { DrawerProvider } from "./context/DrawerContext";
import ContextDrawer from "./components/ContextDrawer";
import DiagnosticsPanel from "./components/DiagnosticsPanel";

function App() {
  return (
    <DrawerProvider>
      <AppRoutes />
      <ContextDrawer />
      <DiagnosticsPanel />
    </DrawerProvider>
  );
}

export default App;
