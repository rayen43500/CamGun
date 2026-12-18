import '@fontsource/barlow/400.css'
import '@fontsource/barlow/500.css'
import '@fontsource/barlow/600.css'
import '@fontsource/chakra-petch/600.css'
import '@fontsource/chakra-petch/700.css'
import './index.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router'
import { AppLayout, RequireAuth } from './components/Layout'
import { ArsenalPage } from './pages/Arsenal'
import { AuthPage } from './pages/Auth'
import { DashboardPage } from './pages/Dashboard'
import { HistoryPage } from './pages/History'
import { LandingPage } from './pages/Landing'
import { LeaderboardPage } from './pages/Leaderboard'
import { CameraPage } from './pages/CameraSetup'
import { PlayPage } from './pages/Play'
import { ProfilePage } from './pages/Profile'
import { RoomPage } from './pages/Room'
import { ShopPage } from './pages/Shop'
import { CameraProvider } from './state/camera'
import { SessionProvider } from './state/session'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <SessionProvider>
        <CameraProvider>
          <Routes>
            <Route path="/" element={<LandingPage />} />
            <Route path="/connexion" element={<AuthPage key="login" mode="login" />} />
            <Route path="/inscription" element={<AuthPage key="register" mode="register" />} />
            <Route element={<RequireAuth />}>
              <Route path="/room/:code" element={<RoomPage />} />
              <Route element={<AppLayout />}>
                <Route path="/accueil" element={<DashboardPage />} />
                <Route path="/jouer" element={<PlayPage />} />
                <Route path="/camera" element={<CameraPage />} />
                <Route path="/arsenal" element={<ArsenalPage />} />
                <Route path="/boutique" element={<ShopPage />} />
                <Route path="/classement" element={<LeaderboardPage />} />
                <Route path="/historique" element={<HistoryPage />} />
                <Route path="/profil" element={<ProfilePage />} />
              </Route>
            </Route>
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </CameraProvider>
      </SessionProvider>
    </BrowserRouter>
  </StrictMode>,
)
