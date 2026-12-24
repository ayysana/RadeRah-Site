import { HashRouter, Navigate, Route, Routes } from "react-router-dom";
import Layout from "./components/Layout";
import { StoreProvider } from "./lib/store";
import Home from "./pages/Home";
import Konkur from "./pages/Konkur";
import { SeminarDetail, Seminars } from "./pages/Seminars";
import { CourseDetail, Courses } from "./pages/Courses";
import Contact from "./pages/Contact";
import { Login, Signup } from "./pages/Auth";
import Dashboard from "./pages/Dashboard";
import Admin from "./pages/Admin";

export default function App() {
  return (
    <StoreProvider>
      <HashRouter>
        <Layout>
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/konkur" element={<Konkur />} />
            <Route path="/seminars" element={<Seminars />} />
            <Route path="/seminars/:id" element={<SeminarDetail />} />
            <Route path="/courses" element={<Courses />} />
            <Route path="/courses/:id" element={<CourseDetail />} />
            <Route path="/contact" element={<Contact />} />
            <Route path="/login" element={<Login />} />
            <Route path="/signup" element={<Signup />} />
            <Route path="/dashboard" element={<Dashboard />} />
            <Route path="/admin" element={<Admin />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Layout>
      </HashRouter>
    </StoreProvider>
  );
}
