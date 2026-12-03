import { Navigate, Outlet, Route, Routes } from "react-router";
import { NavBar } from "@/components/NavBar";
import IntakePage from "@/intake/IntakePage";
import ClaimDetailPage from "@/review/ClaimDetailPage";
import ClaimsListPage from "@/review/ClaimsListPage";
import ProfilePage from "@/session/ProfilePage";
import RequireUser from "@/session/RequireUser";
import RolePickerPage from "@/session/RolePickerPage";

// Every page except /start needs a signed-in user, and shows the nav bar above it.
function SignedInLayout() {
  return (
    <RequireUser>
      <NavBar />
      <main className="mx-auto max-w-5xl p-4">
        <Outlet />
      </main>
    </RequireUser>
  );
}

export default function App() {
  return (
    <Routes>
      <Route path="/start" element={<RolePickerPage />} />
      <Route element={<SignedInLayout />}>
        <Route path="/" element={<ClaimsListPage />} />
        <Route path="/claims/:id" element={<ClaimDetailPage />} />
        <Route path="/intake" element={<IntakePage />} />
        <Route path="/profile" element={<ProfilePage />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
