import { Routes, Route } from "react-router-dom";
import { Toaster } from "@/components/ui/sonner";
import Landing from "@/pages/landing";
import Login from "@/pages/login";
import Register from "@/pages/Register";
import JoinInvite from "@/pages/JoinInvite";
import CustomerMenu from "@/pages/CustomerMenu";
import TrackOrder from "@/pages/TrackOrder";
import Kitchen from "@/pages/kitchen";
import NotFound from "@/pages/NotFound";
import DashboardLayout from "@/pages/dashboard/Layout";
import Overview from "@/pages/dashboard/overview";
import Orders from "@/pages/dashboard/orders";
import Tables from "@/pages/dashboard/tables";
import MenuPage from "@/pages/dashboard/menu";
import Staff from "@/pages/dashboard/staff";
import SettingsPage from "@/pages/dashboard/settings";

// One <Route> per page in src/pages; BrowserRouter already wraps this in main.tsx.
export default function App() {
  return (
    <>
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />
        <Route path="/join/:token" element={<JoinInvite />} />
        <Route path="/r/:slug" element={<CustomerMenu />} />
        <Route path="/track/:token" element={<TrackOrder />} />
        <Route path="/kitchen" element={<Kitchen />} />
        <Route path="/dashboard" element={<DashboardLayout />}>
          <Route index element={<Overview />} />
          <Route path="orders" element={<Orders />} />
          <Route path="tables" element={<Tables />} />
          <Route path="menu" element={<MenuPage />} />
          <Route path="staff" element={<Staff />} />
          <Route path="settings" element={<SettingsPage />} />
        </Route>
        <Route path="*" element={<NotFound />} />
      </Routes>
      <Toaster richColors />
    </>
  );
}
