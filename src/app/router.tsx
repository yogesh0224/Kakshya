import { lazy, Suspense, useEffect } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { TeacherShell } from "../layouts/TeacherShell";
import { TodayPage } from "../features/today/TodayPage";
import { ClassesPage, ClassPage } from "../features/classes/ClassPages";
import { LibraryPage, ResourcePage } from "../features/resources/ResourcePages";
import { LoadingPage, NotFound } from "../components/ui";

const PreflightPage = lazy(
  () => import("../features/live-session/PreflightPage"),
);
const DemoClassroom = lazy(
  () => import("../features/live-session/DemoClassroom"),
);
function RouteFocus() {
  const { pathname } = useLocation();
  useEffect(() => {
    document
      .querySelector<HTMLElement>("main h1")
      ?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
}
export function AppRoutes() {
  return (
    <>
      <RouteFocus />
      <Suspense
        fallback={
          <main>
            <LoadingPage />
          </main>
        }
      >
        <Routes>
          <Route path="/" element={<Navigate to="/teacher/today" replace />} />
          <Route element={<TeacherShell />}>
            <Route path="/teacher/today" element={<TodayPage />} />
            <Route path="/teacher/classes" element={<ClassesPage />} />
            <Route
              path="/teacher/classes/:classId/overview"
              element={<ClassPage />}
            />
            <Route path="/teacher/library" element={<LibraryPage />} />
            <Route
              path="/teacher/library/:resourceId"
              element={<ResourcePage />}
            />
            <Route path="*" element={<NotFound />} />
          </Route>
          <Route path="/live/:classId/preflight" element={<PreflightPage />} />
          <Route
            path="/live/:classId/session/demo"
            element={<DemoClassroom />}
          />
        </Routes>
      </Suspense>
    </>
  );
}
