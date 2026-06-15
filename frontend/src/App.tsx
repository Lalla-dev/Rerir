import AppRoutes from "./routes/AppRoutes";
import { DrawerProvider } from "./context/DrawerContext";
import ContextDrawer from "./components/ContextDrawer";

function App() {
  return (
    <DrawerProvider>
      <AppRoutes />
      <ContextDrawer />
    </DrawerProvider>
  );
}

export default App;
