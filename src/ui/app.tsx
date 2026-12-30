import { BrowserRouter, Navigate, Route, Routes } from 'react-router';
import { SWRConfig } from 'swr';

import { NewPage } from './routes/release/new-page';
import { SharedPage } from './routes/release/shared-page';
import { SearchPage } from './routes/search/search-page';

// Results don't change while someone looks at them.
const swr = { revalidateOnFocus: false, revalidateOnReconnect: false };

/** The SPA: search at `/`, `/new` creates a page, then `/:shareId` is that page. */
export function App() {
  return (
    <SWRConfig value={swr}>
      <BrowserRouter>
        <Routes>
          <Route index element={<SearchPage />} />
          <Route path="new" element={<NewPage />} />
          <Route path=":shareId" element={<SharedPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </SWRConfig>
  );
}
