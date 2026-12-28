import { BrowserRouter, Navigate, Route, Routes } from 'react-router';
import { SWRConfig } from 'swr';

import { ReleasePage } from './routes/release/release-page';
import { SearchPage } from './routes/search/search-page';

// Results don't change while someone looks at them.
const swr = { revalidateOnFocus: false, revalidateOnReconnect: false };

/** The SPA: search at `/`, and one page per song or album. */
export function App() {
  return (
    <SWRConfig value={swr}>
      <BrowserRouter>
        <Routes>
          <Route index element={<SearchPage />} />
          <Route path="song/:id" element={<ReleasePage kind="song" />} />
          <Route path="album/:id" element={<ReleasePage kind="album" />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </SWRConfig>
  );
}
