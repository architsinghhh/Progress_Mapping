import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { SmoothScroll } from '@/app/SmoothScroll'
import { AuthProvider } from '@/features/auth/AuthContext'
import { LoginPage } from '@/features/auth/LoginPage'
import { RequireAuth } from '@/features/auth/RequireAuth'
import { DashboardPage } from '@/features/dashboard/DashboardPage'
import { ProjectPortfolioPage } from '@/features/portfolio/ProjectPortfolioPage'

export default function App() {
  return (
    <AuthProvider>
      <SmoothScroll>
        <BrowserRouter>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route
              path="/"
              element={
                <RequireAuth>
                  <ProjectPortfolioPage />
                </RequireAuth>
              }
            />
            <Route
              path="/builders/:builderId"
              element={
                <RequireAuth>
                  <ProjectPortfolioPage />
                </RequireAuth>
              }
            />
            <Route
              path="/projects/:projectId"
              element={
                <RequireAuth>
                  <DashboardPage />
                </RequireAuth>
              }
            />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </SmoothScroll>
    </AuthProvider>
  )
}
