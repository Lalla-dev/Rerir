import { Routes, Route } from "react-router-dom";

import AppLayout from "../layouts/AppLayout";

import Dashboard from "../pages/Dashboard";
import Contacts from "../pages/Contacts";
import Pipeline from "../pages/Pipeline";
import Followups from "../pages/Followups";
import Insights from "../pages/Insights";
import Workspace from "../pages/Workspace";
import Capture from "../pages/Capture";
import MeetingProcessor from "../pages/MeetingProcessor";
import Calendar from "../pages/Calendar";
import DataStudio from "../pages/DataStudio";

export default function AppRoutes() {
  return (
    <AppLayout>
      <Routes>
        <Route path="/" element={<Dashboard />} />
        <Route path="/contacts" element={<Contacts />} />
        <Route path="/pipeline" element={<Pipeline />} />
        <Route path="/followups" element={<Followups />} />
        <Route path="/insights" element={<Insights />} />
        <Route path="/capture" element={<Capture />} />
        <Route path="/meeting-processor" element={<MeetingProcessor />} />
        <Route path="/calendar" element={<Calendar />} />
        <Route path="/workspace/:contactName" element={<Workspace />} />
        <Route path="/data-studio" element={<DataStudio />} />
      </Routes>
    </AppLayout>
  );
}